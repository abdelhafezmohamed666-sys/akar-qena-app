require("dotenv").config();
const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 4000;
const COMMISSION_RATE = 0.01; // عمولة ثابتة 1% فقط
const ADMIN_WHATSAPP = "201098485104";
const FALLBACK_IMAGE = "https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=800&q=80";
const DB_DIR = process.env.RAILWAY_VOLUME_MOUNT_PATH || __dirname;
const DB_PATH = path.join(DB_DIR, "db.json");

if (!fs.existsSync(DB_PATH)) {
  fs.writeFileSync(DB_PATH, JSON.stringify({ properties: [], contactRequests: [] }, null, 2));
}
app.use(cors());
app.use(express.json({ limit: "2mb" }));

function getExpectedAdminKey() {
  return process.env.ADMIN_KEY || "akar-qena-admin";
}

function isAuthorizedAdmin(req) {
  const adminKey = req.headers["x-admin-key"] || req.body?.adminKey;
  return Boolean(adminKey && adminKey === getExpectedAdminKey());
}

function normalizeImages(inputImages, fallbackImage) {
  const list = Array.isArray(inputImages) ? inputImages : [];
  const cleaned = list
    .map(url => (typeof url === "string" ? url.trim() : ""))
    .filter(url => url.startsWith("http://") || url.startsWith("https://"))
    .slice(0, 6);

  if (cleaned.length > 0) return cleaned;

  const single = typeof fallbackImage === "string" ? fallbackImage.trim() : "";
  if (single.startsWith("http://") || single.startsWith("https://")) {
    return [single];
  }
  return [];
}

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
          commissionAmount: Math.round(780000 * COMMISSION_RATE),
          sellerName: "الحاج محمود عبد الرحيم",
          sellerPhone: "01012345678",
          image: FALLBACK_IMAGE,
          images: [FALLBACK_IMAGE],
          source: "مالك مباشر",
          desc: "قطعة مستوية بالكامل بحدود واضحة ومراجعة في قنا الجديدة."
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
  const safeList = db.properties.map(({ sellerName, sellerPhone, ...publicProp }) => {
    const images = normalizeImages(publicProp.images, publicProp.image);
    return {
      ...publicProp,
      image: images[0] || FALLBACK_IMAGE,
      images: images.length ? images : [FALLBACK_IMAGE],
      sellerMasked: true,
      adminWhatsapp: ADMIN_WHATSAPP
    };
  });
  res.json(safeList);
});

app.post("/api/properties", (req, res) => {
  if (!isAuthorizedAdmin(req)) {
    return res.status(401).json({ error: "غير مصرح بإضافة عقار — مطلوب مفتاح الإدارة" });
  }

  const db = loadDB();
  const price = Number(req.body.price || 0);
  const type = req.body.type || "أرض";
  const images = normalizeImages(req.body.images, req.body.image);
  const primaryImage = images[0] || FALLBACK_IMAGE;

  const newProp = {
    id: Date.now(),
    type,
    purpose: req.body.purpose || "بيع",
    title: req.body.title || "",
    governorate: "قنا",
    location: req.body.location || "",
    plot: req.body.plot || req.body.plotNumber || "",
    area: Number(req.body.area || 0),
    rooms: type === "أرض" ? null : Number(req.body.rooms || 0),
    price,
    commissionRate: COMMISSION_RATE,
    commissionAmount: Math.round(price * COMMISSION_RATE),
    sellerName: req.body.sellerName || "",
    sellerPhone: req.body.sellerPhone || "",
    source: req.body.source || "مالك مباشر",
    desc: req.body.desc || "",
    image: primaryImage,
    images: images.length ? images : [primaryImage]
  };

  db.properties.unshift(newProp);
  saveDB(db);
  res.status(201).json({
    id: newProp.id,
    commissionRatePercent: 1,
    commissionAmount: newProp.commissionAmount,
    property: newProp
  });
});

app.delete("/api/properties/:id", (req, res) => {
  if (!isAuthorizedAdmin(req)) {
    return res.status(401).json({ error: "غير مصرح بالحذف" });
  }

  const id = Number(req.params.id);
  const db = loadDB();
  const before = db.properties.length;
  db.properties = db.properties.filter(p => Number(p.id) !== id);
  saveDB(db);

  if (db.properties.length === before) {
    return res.status(404).json({ error: "العقار غير موجود" });
  }
  res.json({ ok: true, deletedId: id });
});

app.post("/api/requests", (req, res) => {
  const db = loadDB();
  const isAddPropertyRequest = req.body.type === "new_property_request";
  const prop = db.properties.find(p => Number(p.id) === Number(req.body.propertyId));
  const images = normalizeImages(req.body.images, req.body.image);

  const record = isAddPropertyRequest
    ? {
        id: Date.now(),
        type: "new_property_request",
        title: req.body.title || "",
        location: req.body.location || "",
        plot: req.body.plot || "",
        propertyType: req.body.propertyType || "أرض",
        purpose: req.body.purpose || "للبيع",
        source: req.body.source || "مالك مباشر",
        price: Number(req.body.price || 0),
        area: Number(req.body.area || 0),
        rooms: Number(req.body.rooms || 0),
        sellerName: req.body.sellerName || "",
        sellerPhone: req.body.sellerPhone || "",
        image: images[0] || "",
        images,
        note: req.body.note || "",
        status: "جديد - بانتظار المراجعة",
        createdAt: new Date().toISOString()
      }
    : {
        id: Date.now(),
        type: "contact_request",
        propertyId: req.body.propertyId,
        propTitle: prop ? prop.title : "عقار غير محدد",
        plotNumber: prop ? prop.plot : "",
        sellerInfo: prop ? `${prop.sellerName || ""} — ${prop.sellerPhone || ""}` : "",
        buyerName: req.body.buyerName,
        buyerPhone: req.body.buyerPhone,
        note: req.body.note || "",
        status: "جديد - بانتظار الإدارة",
        createdAt: new Date().toISOString()
      };

  db.contactRequests = db.contactRequests || [];
  db.contactRequests.unshift(record);
  saveDB(db);
  res.status(201).json({ ok: true, id: record.id });
});

app.get("/api/admin/overview", (req, res) => {
  if (!isAuthorizedAdmin(req)) {
    return res.status(401).json({ error: "غير مصرح بالدخول" });
  }

  const db = loadDB();
  const totalCommission = db.properties.reduce((sum, p) => sum + (p.commissionAmount || 0), 0);
  res.json({
    commissionRatePercent: 1,
    totalCommission,
    properties: db.properties,
    contactRequests: db.contactRequests || []
  });
});

app.get("/api/admin/requests", (req, res) => {
  if (!isAuthorizedAdmin(req)) {
    return res.status(401).json({ error: "غير مصرح بالدخول" });
  }

  const db = loadDB();
  res.json({ requests: db.contactRequests || [] });
});

app.delete("/api/admin/requests/:id", (req, res) => {
  if (!isAuthorizedAdmin(req)) {
    return res.status(401).json({ error: "غير مصرح بالحذف" });
  }

  const id = Number(req.params.id);
  const db = loadDB();
  const list = db.contactRequests || [];
  const before = list.length;
  db.contactRequests = list.filter(r => Number(r.id) !== id);
  saveDB(db);

  if (db.contactRequests.length === before) {
    return res.status(404).json({ error: "الطلب غير موجود" });
  }
  res.json({ ok: true, deletedId: id });
});

app.post("/api/admin/login", (req, res) => {
  if (!isAuthorizedAdmin(req)) {
    return res.status(401).json({ ok: false, error: "مفتاح الإدارة غير صحيح" });
  }
  res.json({ ok: true, commissionRatePercent: 1, adminWhatsapp: ADMIN_WHATSAPP });
});

loadDB();
app.listen(PORT, () => {
  console.log(`AKAR backend running on http://localhost:${PORT} (Persistent DB enabled)`);
});