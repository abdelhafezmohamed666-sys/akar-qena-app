require("dotenv").config();
const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 4000;
const COMMISSION_RATE = 0.01; // عمولة ثابتة 1% فقط
const ADMIN_WHATSAPP = "201098485104";
const DB_PATH = path.join(__dirname, "db.json");

app.use(cors());
app.use(express.json());

function loadDB() {
  if (!fs.existsSync(DB_PATH)) {
    const initialData = {
      properties: [
        {
          id: 101,
          type: "أرض",
          purpose: "بيع",
          title: "قطعة أرض سكنية مميزة بالحي الأول",
          governorate: "قنا",
          location: "قنا الجديدة",
          plot: "قطعة 114 - مجاورة 2",
          area: 276,
          rooms: null,
          price: 780000,
          commissionRate: COMMISSION_RATE,
          commissionAmount: 780000 * COMMISSION_RATE,
          sellerName: "الحاج محمود عبد الرحيم",
          sellerPhone: "01012345678"
        }
      ],
      contactRequests: []
    };
    fs.writeFileSync(DB_PATH, JSON.stringify(initialData, null, 2), "utf8");
    return initialData;
  }
  return JSON.parse(fs.readFileSync(DB_PATH, "utf8"));
}

function saveDB(data) {
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2), "utf8");
}

app.get("/api/properties", (req, res) => {
  const db = loadDB();
  const safeList = db.properties.map(({ sellerName, sellerPhone, ...publicProp }) => ({
    ...publicProp,
    sellerMasked: true,
    adminWhatsapp: ADMIN_WHATSAPP
  }));
  res.json(safeList);
});

app.post("/api/properties", (req, res) => {
  const db = loadDB();
  const price = Number(req.body.price || 0);
  const type = req.body.type || "أرض";
  const newProp = {
    id: Date.now(),
    type,
    purpose: req.body.purpose || "بيع",
    title: req.body.title || "",
    governorate: "قنا",
    location: req.body.location || "",
    plot: req.body.plot || "",
    area: Number(req.body.area || 0),
    rooms: type === "أرض" ? null : Number(req.body.rooms || 0),
    price,
    commissionRate: COMMISSION_RATE,
    commissionAmount: Math.round(price * COMMISSION_RATE),
    sellerName: req.body.sellerName || "",
    sellerPhone: req.body.sellerPhone || ""
  };
  db.properties.unshift(newProp);
  saveDB(db);
  res.status(201).json({ id: newProp.id, commissionAmount: newProp.commissionAmount });
});

app.post("/api/requests", (req, res) => {
  const db = loadDB();
  const record = {
    id: Date.now(),
    propertyId: req.body.propertyId,
    buyerName: req.body.buyerName,
    buyerPhone: req.body.buyerPhone,
    note: req.body.note || "",
    createdAt: new Date().toISOString()
  };
  db.contactRequests.unshift(record);
  saveDB(db);
  res.status(201).json({ ok: true, id: record.id });
});

app.get("/api/admin/overview", (req, res) => {
  const adminKey = req.headers["x-admin-key"];
  const expectedKey = process.env.ADMIN_KEY || "akar-qena-admin";
  if (adminKey !== expectedKey) {
    return res.status(401).json({ error: "غير مصرح بالدخول" });
  }

  const db = loadDB();
  const totalCommission = db.properties.reduce((sum, p) => sum + (p.commissionAmount || 0), 0);
  res.json({
    commissionRatePercent: 1,
    totalCommission,
    properties: db.properties,
    contactRequests: db.contactRequests
  });
});

app.post("/api/admin/login", (req, res) => {
  const key = req.headers["x-admin-key"] || req.body?.adminKey;
  const expectedKey = process.env.ADMIN_KEY || "akar-qena-admin";
  if (key !== expectedKey) {
    return res.status(401).json({ ok: false, error: "مفتاح الإدارة غير صحيح" });
  }
  res.json({ ok: true, commissionRatePercent: 1, adminWhatsapp: ADMIN_WHATSAPP });
});

loadDB();
app.listen(PORT, () => {
  console.log(`AKAR backend running on http://localhost:${PORT} (Persistent DB enabled)`);
});