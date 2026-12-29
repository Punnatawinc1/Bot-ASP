// npm i discord.js@latest dotenv   (ต้อง discord.js >= 14.19 สำหรับ Components V2)
// .env:
//   TOKEN=, GUILD_ID=
//   PANEL_CHANNEL_ID=  (ห้องที่ให้บอทโพสต์/อัปเดตแผงเมนูอัตโนมัติ)
//   CATEGORY_ID=       (ไม่บังคับ: หมวดที่สร้างห้องออเดอร์)
//   STAFF_ROLE_ID=     (ไม่บังคับ: ยศทีมงาน)
//   LOG_CHANNEL_ID=    (ไม่บังคับ: ห้อง log ของทีมงาน บันทึกว่าใครยืนยัน/ส่งคีย์)
//   SALES_CHANNEL_ID=  (ห้องสรุปยอดขายอัตโนมัติทุกเที่ยงคืน)
//   ADMIN_CONTROL_CHANNEL_ID= (ห้องแผงควบคุมแอดมิน จัดการสต็อกคีย์)
//   TRANSCRIPT_CHANNEL_ID= (ห้องเก็บประวัติแชท/Transcript ก่อนปิดห้อง)
//   REDOWNLOAD_CHANNEL_ID= (ไม่บังคับ: ห้องให้ลูกค้ากดรับไฟล์/ลิงก์สินค้าที่ซื้อไปแล้ว)
//   RECEIVER_MATCH=    (ไม่บังคับ: คำค้นชื่อผู้รับบนสลิปสำหรับ OCR คั่นด้วย , เช่น ชื่อไทย,ชื่ออังกฤษ — ถ้าไม่ใส่จะใช้ชื่อจาก PROMPTPAY_NAME)
//   วางไฟล์ logo.png ไว้โฟลเดอร์เดียวกับ index.js (โลโก้ร้านบนแผงเมนู)
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const generatePayload = require('promptpay-qr');
const QRCode = require('qrcode');
let jsQR = null;
let jpegJs = null;
let PNG = null;
let createOcrWorker = null;
try { jsQR = require('jsqr'); } catch {}
try { jpegJs = require('jpeg-js'); } catch {}
try { ({ PNG } = require('pngjs')); } catch {}
try { ({ createWorker: createOcrWorker } = require('tesseract.js')); } catch {}
const {
  Client, GatewayIntentBits, ActionRowBuilder, ButtonBuilder, ButtonStyle,
  StringSelectMenuBuilder, EmbedBuilder, ChannelType, PermissionFlagsBits,
  PermissionsBitField, MessageFlags, ContainerBuilder, TextDisplayBuilder,
  SeparatorBuilder, SeparatorSpacingSize, MediaGalleryBuilder, MediaGalleryItemBuilder,
  ModalBuilder, TextInputBuilder, TextInputStyle, AttachmentBuilder,
} = require('discord.js');

const { TOKEN, GUILD_ID, PANEL_CHANNEL_ID, CATEGORY_ID, STAFF_ROLE_ID,
  PROMPTPAY_ID, PROMPTPAY_NAME, RECEIVER_MATCH, LOG_CHANNEL_ID, CUSTOMER_ROLE_ID } = process.env;
// ห้องที่รวมวิธีใช้งานเบื้องต้นและวิธีแก้ปัญหา (บอทแนบลิงก์ห้องนี้ให้ลูกค้าตอนส่งคีย์) เปลี่ยนได้ด้วยตัวแปร GUIDE_CHANNEL_ID
const GUIDE_CHANNEL_ID = process.env.GUIDE_CHANNEL_ID || '1566775273188237482';
const SALES_CHANNEL_ID = process.env.SALES_CHANNEL_ID || '1580415812148142080';
const ADMIN_CONTROL_CHANNEL_ID = process.env.ADMIN_CONTROL_CHANNEL_ID || '1580469943487430666';
const TRANSCRIPT_CHANNEL_ID = process.env.TRANSCRIPT_CHANNEL_ID || '1580470844285657214';
const REDOWNLOAD_CHANNEL_ID = process.env.REDOWNLOAD_CHANNEL_ID || '';
const ADMIN_ROLE_ID = process.env.ADMIN_ROLE_ID || '1566451722279452793';
const DATA_DIR = process.env.DATA_DIR
  || (process.platform === 'linux' && fs.existsSync('/app/data') ? '/app/data' : __dirname);
const dataPath = (name) => path.join(DATA_DIR, name);
const LOGO_PATH = path.join(__dirname, 'logo.png');
const HAS_LOGO = fs.existsSync(LOGO_PATH);
const findQrFile = () => [DATA_DIR, __dirname]
  .flatMap((dir) => ['qr.png', 'qr.jpg', 'qr.jpeg'].map((f) => path.join(dir, f)))
  .find((p) => fs.existsSync(p));

// ====== ตั้งค่าร้าน แก้ตรงนี้ ======
const SHOP_NAME = 'ASP SHOP';
const SHOP_DESC = 'ร้านค้า กดปุ่มด้านล่างได้เลย ';
// true = ลูกค้าต้องกดปุ่ม "ส่งสลิป" ก่อน บอทถึงจะตอบรูปที่ส่ง (กันบอทตอบรูปอื่นที่ไม่ใช่สลิป)
const REQUIRE_SLIP_BUTTON = false;
// ใส่ delivery ในสินค้าแต่ละชิ้น เพื่อให้บอทส่งไฟล์/ลิงก์ของสินค้านั้นตอนแอดมินกดยืนยัน
//   delivery: { type: 'file', path: 'files/ชื่อไฟล์.zip' }  = แนบไฟล์ zip (วางไฟล์ในโฟลเดอร์ files)
//   delivery: { type: 'link', url: 'https://drive.google.com/...' } = ส่งลิงก์ Drive
//   ไม่ใส่ หรือ { type: 'none' } = แอดมินส่งสินค้าเอง
// ตัวอย่าง: { id: 'Fishing Orca', label: 'Fishing Orca', price: 239, delivery: { type: 'file', path: 'files/orca.zip' } },
const PRODUCTS = [
  { id: 'Fishing Orca', label: 'Fishing Orca', price: 222, roleId: '1586717381894475840' },
  { id: 'Fishing Social', label: 'Fishing Social', price: 222, roleId: '1586716117861138542' },
  { id: 'Fishing Wavevy', label: 'Fishing Wavevy', price: 222, roleId: '1586715688054169770' },
  { id: 'Fishing Los Leopard', label: 'Fishing Los Leopard', price: 222, roleId: '1586716047182930022' },
  { id: 'Fishing Hope Commu', label: 'Fishing Hope Commu', price: 222, roleId: '1586715981290541108' },
  { id: 'Fishing Bit town', label: 'Fishing Bit town', price: 222, roleId: '1586715824666710176' },
  { id: 'Fishing Last city', label: 'Fishing Last city', price: 222, roleId: '1586715914403979374' },
  { id: 'Fishing Test Town', label: 'Fishing Test Town', price: 222, roleId: '1586716554668675242' },
  { id: 'Newthings(GTA SAN)', label: 'Newthings(GTA SAN)', price: 222, roleId: '1586716851084460172' },
];

// ลิงก์/ไฟล์สินค้าเก็บแยกในไฟล์ delivery.json (ไม่ขึ้น GitHub) เพื่อไม่ให้ลิงก์หลุดจาก repo สาธารณะ
// รูปแบบ: { "ชื่อ id สินค้า": { "type": "link", "url": "..." } หรือ { "type": "file", "path": "files/xxx.zip" } }
let DELIVERY = {};
try {
  if (process.env.DELIVERY_JSON?.trim()) {
    DELIVERY = JSON.parse(process.env.DELIVERY_JSON);
    console.log(`โหลดข้อมูลสินค้าสำเร็จ ${Object.keys(DELIVERY).length} รายการ (จากตัวแปร DELIVERY_JSON)`);
  } else {
    const deliveryPath = [dataPath('delivery.json'), path.join(__dirname, 'delivery.json')].find((p) => fs.existsSync(p));
    if (deliveryPath) {
      DELIVERY = JSON.parse(fs.readFileSync(deliveryPath, 'utf8'));
      console.log(`โหลดข้อมูลสินค้าสำเร็จ ${Object.keys(DELIVERY).length} รายการ (จากไฟล์ ${deliveryPath})`);
    } else {
      console.warn('ไม่พบไฟล์ delivery.json หรือตัวแปร DELIVERY_JSON สินค้าจะต้องส่งเอง');
    }
  }
} catch (err) {
  console.warn('อ่าน delivery.json / DELIVERY_JSON ไม่ได้ สินค้าจะต้องส่งเอง:', err.message);
}


// ====== เก็บออเดอร์ลงไฟล์ ======
const DB = dataPath('orders.json');
const loadOrders = () => { try { return JSON.parse(fs.readFileSync(DB, 'utf8')); } catch { return []; } };
const saveOrders = (o) => {
  fs.writeFileSync(DB, JSON.stringify(o, null, 2));
  scheduleDbSync();
};
// ====== ตัวนับเลขห้อง "ติดต่อแอดมิน" และสถานะรายงานยอดขาย ======
const CNT = dataPath('counter.json');
const loadMeta = () => { try { return JSON.parse(fs.readFileSync(CNT, 'utf8')); } catch { return {}; } };
const saveMeta = (patch) => {
  const data = { ...loadMeta(), ...patch };
  fs.writeFileSync(CNT, JSON.stringify(data));
  scheduleDbSync();
  return data;
};
const loadCounter = () => loadMeta().admin || 0;
const saveCounter = (n) => saveMeta({ admin: n });

// ====== สต็อกคีย์ ======
const KEYS_DB = dataPath('keys.json');
const LOW_STOCK_THRESHOLD = 3;

function loadKeys() {
  try {
    const parsed = JSON.parse(fs.readFileSync(KEYS_DB, 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}
const saveKeys = (data) => fs.writeFileSync(KEYS_DB, JSON.stringify(data, null, 2));
const getKeyCount = (productId) => (Array.isArray(loadKeys()[productId]) ? loadKeys()[productId].length : 0);

function addKeys(productId, rawText) {
  const keys = loadKeys();
  const list = Array.isArray(keys[productId]) ? [...keys[productId]] : [];
  const existing = new Set(list);
  let added = 0;
  let skipped = 0;
  for (const line of (rawText || '').split(/\r?\n/)) {
    const k = line.trim();
    if (!k) continue;
    if (existing.has(k)) { skipped += 1; continue; }
    existing.add(k);
    list.push(k);
    added += 1;
  }
  keys[productId] = list;
  saveKeys(keys);
  return { added, skipped, total: list.length };
}

function popKey(productId) {
  const keys = loadKeys();
  const list = Array.isArray(keys[productId]) ? keys[productId] : [];
  if (!list.length) return { key: null, remaining: 0 };
  const key = list.shift();
  keys[productId] = list;
  saveKeys(keys);
  return { key, remaining: list.length };
}

function clearKeys(productId) {
  const keys = loadKeys();
  const removed = Array.isArray(keys[productId]) ? keys[productId].length : 0;
  keys[productId] = [];
  saveKeys(keys);
  return removed;
}

function buildStockEmbed() {
  const keys = loadKeys();
  let totalAll = 0;
  const lines = PRODUCTS.map((p) => {
    const count = Array.isArray(keys[p.id]) ? keys[p.id].length : 0;
    totalAll += count;
    const badge = count === 0 ? '🔴 หมด' : count <= LOW_STOCK_THRESHOLD ? '🟡 ใกล้หมด' : '🟢 พร้อมส่ง';
    return `${badge} **${p.label}** — \`${count}\` คีย์`;
  });
  return new EmbedBuilder()
    .setTitle('📦 สต็อกคีย์สินค้าอัตโนมัติ')
    .setColor(0x5865f2)
    .setDescription(lines.join('\n') || 'ไม่มีสินค้าในระบบ')
    .setFooter({ text: `คีย์คงเหลือรวมทั้งหมด ${totalAll} คีย์` })
    .setTimestamp();
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
});

// ====== แผงเมนูหลัก ======
function buildPanel() {
  const sep = () => new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);
  const text = (t) => new TextDisplayBuilder().setContent(t);
  const btn = (id, label, style, emoji) =>
    new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style).setEmoji(emoji);

  const c = new ContainerBuilder().setAccentColor(0x5865f2);
  if (HAS_LOGO) {
    c.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://logo.png')),
    );
  }
  c.addTextDisplayComponents(text(`# ${SHOP_NAME}\n${SHOP_DESC}`))
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(text('## Shop'))
    .addActionRowComponents(new ActionRowBuilder().addComponents(
      btn('buy', 'Buy-ซื้อ', ButtonStyle.Success, '🛒'),
      btn('prices', 'Price List-ราคา', ButtonStyle.Secondary, '💰'),
    ))
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(text('## Customer'))
    .addActionRowComponents(new ActionRowBuilder().addComponents(
      btn('myorders', 'My Orders', ButtonStyle.Primary, '📦'),
      btn('ticket', 'Ticket', ButtonStyle.Primary, '🎫'),
      btn('support', 'แจ้งปัญหา', ButtonStyle.Danger, '🛟'),

    ));
  return c;
}

// โพสต์แผงใหม่ หรือแก้ข้อความเดิมของบอท (ไม่เกิดแผงซ้ำ)
async function postPanel(channel) {
  const payload = { components: [buildPanel()], flags: MessageFlags.IsComponentsV2 };
  if (HAS_LOGO) payload.files = [new AttachmentBuilder(LOGO_PATH, { name: 'logo.png' })];
  const msgs = await channel.messages.fetch({ limit: 20 });
  const old = msgs.find((m) => m.author.id === client.user.id && m.flags.has(MessageFlags.IsComponentsV2));
  return old ? old.edit({ ...payload, attachments: [] }) : channel.send(payload);
}

// ====== แผงควบคุมแอดมิน (จัดการสต็อกคีย์) ======
function buildAdminPanel() {
  const keys = loadKeys();
  const stockLines = PRODUCTS.map((p) => {
    const count = Array.isArray(keys[p.id]) ? keys[p.id].length : 0;
    const badge = count === 0 ? '🔴' : count <= LOW_STOCK_THRESHOLD ? '🟡' : '🟢';
    return `${badge} **${p.label}**: \`${count}\` คีย์`;
  }).join('\n');

  return new EmbedBuilder()
    .setTitle('⚙️ แผงควบคุมร้านค้า (Admin)')
    .setColor(0x5865f2)
    .addFields(
      {
        name: '📦 สต็อกคีย์คงเหลือ',
        value: (stockLines || 'ไม่มีสินค้าในระบบ').slice(0, 1024),
      },
    )
    .setFooter({ text: 'กดปุ่มด้านล่างเพื่อเติมคีย์หรือรีเฟรชสต็อก' })
    .setTimestamp();
}

function buildStockAddModal(productId, label) {
  return new ModalBuilder()
    .setCustomId(`stock_add_modal:${productId}`)
    .setTitle(`เพิ่มคีย์: ${label}`.slice(0, 45))
    .addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('keys')
          .setLabel('วางคีย์ (1 คีย์ ต่อ 1 บรรทัด)')
          .setPlaceholder('KEY-XXXX-1\nKEY-XXXX-2')
          .setStyle(TextInputStyle.Paragraph)
          .setMaxLength(4000)
          .setRequired(true),
      ),
    );
}

const adminControlRow = () => new ActionRowBuilder().addComponents(
  new ButtonBuilder()
    .setCustomId('admin_add_stock')
    .setLabel('เติมคีย์')
    .setEmoji('➕')
    .setStyle(ButtonStyle.Primary),
  new ButtonBuilder()
    .setCustomId('admin_refresh_panel')
    .setLabel('รีเฟรชสถานะ')
    .setEmoji('🔄')
    .setStyle(ButtonStyle.Secondary),
);

async function postAdminPanel(channel) {
  const payload = { embeds: [buildAdminPanel()], components: [adminControlRow()] };
  const msgs = await channel.messages.fetch({ limit: 20 });
  const old = msgs.find((m) => m.author.id === client.user.id && m.components?.some((r) => r.components?.some((c) => c.customId === 'admin_add_stock' || c.customId === 'toggle_auto')));
  return old ? old.edit(payload) : channel.send(payload);
}

async function refreshAdminPanel() {
  if (!ADMIN_CONTROL_CHANNEL_ID) return false;
  const ch = await client.channels.fetch(ADMIN_CONTROL_CHANNEL_ID).catch(() => null);
  if (!ch) return false;
  await postAdminPanel(ch);
  return true;
}

// ====== แผงรับไฟล์ / ลิงก์สินค้าใหม่ (เช็กสิทธิ์ตามออเดอร์ที่ชำระแล้วเท่านั้น) ======
function buildRedownloadPanel() {
  return new EmbedBuilder()
    .setTitle('📦 รับไฟล์ / ลิงก์สินค้าใหม่')
    .setColor(0x57f287)
    .setDescription(
      'กดปุ่มด้านล่างเพื่อรับลิงก์หรือไฟล์สินค้าที่ **คุณเคยสั่งซื้อและยืนยันชำระเงินแล้ว**',
    )
    .setFooter({ text: 'ห้ามแชร์ลิงก์หรือไฟล์ให้ผู้อื่น • หากไม่พบรายการสั่งซื้อ ติดต่อแอดมินผ่านปุ่ม Ticket' });
}

const redownloadRow = () => new ActionRowBuilder().addComponents(
  new ButtonBuilder()
    .setCustomId('redownload_open')
    .setLabel('รับไฟล์ที่ซื้อไปแล้ว')
    .setEmoji('📦')
    .setStyle(ButtonStyle.Success),
);

async function postRedownloadPanel(channel) {
  const payload = { embeds: [buildRedownloadPanel()], components: [redownloadRow()] };
  const msgs = await channel.messages.fetch({ limit: 20 });
  const old = msgs.find((m) => m.author.id === client.user.id && m.components?.some((r) => r.components?.some((c) => c.customId === 'redownload_open')));
  return old ? old.edit(payload) : channel.send(payload);
}

function getOwnedProductIds(userId, member = null) {
  const owned = new Set();
  for (const o of loadOrders()) {
    if (o.userId !== userId || !PAID.includes(o.status)) continue;
    if (Array.isArray(o.deliveredProducts) && o.deliveredProducts.length > 0) {
      for (const rawId of o.deliveredProducts) {
        const resolved = resolveProductId(rawId);
        if (resolved) owned.add(resolved);
      }
    } else if (o.productId) {
      const resolved = resolveProductId(o.productId);
      if (resolved) owned.add(resolved);
    }
  }
  if (member?.roles?.cache) {
    for (const p of PRODUCTS) {
      if (p.roleId && member.roles.cache.has(p.roleId)) {
        owned.add(p.id);
      }
    }
  }
  return [...owned];
}

const hasAllRedownloadAccess = (member) => Boolean(
  member?.roles?.cache?.has(ADMIN_ROLE_ID)
  || member?.permissions?.has(PermissionFlagsBits.Administrator),
);

function getAllRedownloadProductIds() {
  return [...new Set([...PRODUCTS.map((p) => p.id), ...Object.keys(DELIVERY)])];
}

function buildRedownloadReply(guild, productId) {
  const product = PRODUCTS.find((p) => p.id === productId);
  const label = product?.label ?? productId;
  const d = DELIVERY[productId] ?? product?.delivery;
  if (!d || d.type === 'none') {
    return {
      ok: false,
      label,
      payload: {
        content: `⚠️ สินค้า **${label}** ยังไม่ได้ตั้งค่าลิงก์/ไฟล์ในระบบ กรุณากดปุ่ม **Ticket** เพื่อให้แอดมินส่งให้ครับ`,
        ephemeral: true,
      },
    };
  }
  if (d.type === 'link') {
    if (!d.url) {
      return {
        ok: false,
        label,
        payload: {
          content: `⚠️ ไม่พบลิงก์สำหรับสินค้า **${label}** กรุณาติดต่อแอดมินผ่านปุ่ม **Ticket** ครับ`,
          ephemeral: true,
        },
      };
    }
    const embed = new EmbedBuilder()
      .setTitle(`📦 ลิงก์สินค้า: ${label}`)
      .setColor(0x57f287)
      .setDescription(`${d.url}\n\n${GUIDE_CHANNEL_ID ? `📖 วิธีใช้งานเบื้องต้น: <#${GUIDE_CHANNEL_ID}>` : ''}`)
      .setFooter({ text: 'ข้อความนี้เห็นเฉพาะคุณคนเดียว • ห้ามแชร์ลิงก์ให้ผู้อื่น' })
      .setTimestamp();
    return { ok: true, label, payload: { embeds: [embed], ephemeral: true } };
  }
  if (d.type === 'file') {
    const full = [dataPath(d.path), path.join(__dirname, d.path)].find((p) => fs.existsSync(p));
    if (!full) {
      return {
        ok: false,
        label,
        payload: {
          content: `⚠️ ไม่พบไฟล์ของสินค้า **${label}** บนเซิร์ฟเวอร์ กรุณาติดต่อแอดมินผ่านปุ่ม **Ticket** ครับ`,
          ephemeral: true,
        },
      };
    }
    const limit = guild?.maximumUploadLimit ?? 10 * 1024 * 1024;
    if (fs.statSync(full).size > limit) {
      return {
        ok: false,
        label,
        payload: {
          content: `⚠️ ไฟล์ของสินค้า **${label}** ใหญ่เกินขีดจำกัดการส่งของ Discord กรุณาติดต่อแอดมินผ่านปุ่ม **Ticket** เพื่อรับลิงก์ครับ`,
          ephemeral: true,
        },
      };
    }
    return {
      ok: true,
      label,
      payload: {
        content: `📦 ไฟล์สินค้า **${label}** (เห็นเฉพาะคุณคนเดียว • ห้ามแชร์ให้ผู้อื่น)`,
        files: [new AttachmentBuilder(full)],
        ephemeral: true,
      },
    };
  }
  return {
    ok: false,
    label,
    payload: {
      content: `⚠️ การตั้งค่าการส่งสำหรับสินค้า **${label}** ไม่ถูกต้อง กรุณาติดต่อแอดมินผ่านปุ่ม **Ticket** ครับ`,
      ephemeral: true,
    },
  };
}

let started = false;
async function onReady() {
  if (started) return;
  started = true;
  console.log(`Logged in as ${client.user.tag}`);
  try {
    const guild = await client.guilds.fetch(GUILD_ID);
    await guild.commands.set([
      {
        name: 'setup',
        description: 'ส่ง/อัปเดตแผงเมนูร้านค้าในห้องนี้',
        defaultMemberPermissions: PermissionFlagsBits.Administrator.toString(),
      },
      {
        name: 'setup-redownload',
        description: 'ส่ง/อัปเดตแผงกดรับไฟล์ใหม่สำหรับลูกค้าในห้องนี้',
        defaultMemberPermissions: PermissionFlagsBits.Administrator.toString(),
      },
      {
        name: 'sales',
        description: 'ดูสรุปยอดขายรายวัน/รายเดือน (เฉพาะทีมงาน)',
        options: [
          { name: 'date', description: 'ระบุวันที่ เช่น 2026-12-10 หรือ 10/12/2026', type: 3, required: false },
          { name: 'month', description: 'ระบุเดือน เช่น 2026-12 หรือ 12/2026', type: 3, required: false },
        ],
      },
      {
        name: 'recover',
        description: 'กู้คืนออเดอร์จากห้อง Log หรือจากไฟล์ orders.json (เฉพาะทีมงาน)',
        options: [
          { name: 'file', description: 'แนบไฟล์ orders.json ที่ต้องการนำเข้ารวม (ไม่บังคับ)', type: 11, required: false },
        ],
      },
      {
        name: 'stock',
        description: 'จัดการสต็อกคีย์สินค้าอัตโนมัติ (เฉพาะทีมงาน)',
        options: [
          { name: 'view', description: 'ดูจำนวนคีย์คงเหลือของทุกสินค้า', type: 1 },
          {
            name: 'add',
            description: 'เพิ่มคีย์เข้าสต็อก (เปิดฟอร์มวางได้หลายบรรทัด)',
            type: 1,
            options: [
              {
                name: 'product',
                description: 'เลือกสินค้า',
                type: 3,
                required: true,
                choices: PRODUCTS.slice(0, 25).map((p) => ({ name: p.label, value: p.id })),
              },
            ],
          },
          {
            name: 'clear',
            description: 'ล้างคีย์ทั้งหมดของสินค้าที่เลือก',
            type: 1,
            options: [
              {
                name: 'product',
                description: 'เลือกสินค้า',
                type: 3,
                required: true,
                choices: PRODUCTS.slice(0, 25).map((p) => ({ name: p.label, value: p.id })),
              },
            ],
          },
        ],
      },
    ]);
    await syncDbFromDiscord().catch(console.error);
    if (loadOrders().length === 0) {
      const recovered = await recoverOrdersFromLogChannel().catch((e) => { console.error('auto recover error:', e); return 0; });
      if (recovered > 0) console.log(`กู้คืนออเดอร์อัตโนมัติจาก Log: ${recovered} รายการ`);
    }
    if (PANEL_CHANNEL_ID) {
      const ch = await client.channels.fetch(PANEL_CHANNEL_ID).catch(() => null);
      if (ch) await postPanel(ch).catch(console.error);
    }
    await ensureSalesPanel().catch(console.error);
    await refreshAdminPanel().catch(console.error);
    if (REDOWNLOAD_CHANNEL_ID) {
      const ch = await client.channels.fetch(REDOWNLOAD_CHANNEL_ID).catch(() => null);
      if (ch) await postRedownloadPanel(ch).catch(console.error);
    }
    await backupOrders(bkkDayKey(), false).catch(console.error);
    scheduleMidnightSalesReport();
    sendLog('🟢 บอทออนไลน์');
  } catch (err) {
    console.error('startup error:', err);
  }
}
client.once('clientReady', onReady);

// ====== สร้างห้องส่วนตัว ======
async function createTicket(i, type, embed, withPaid, customName) {
  const guild = i.guild;
  const topic = `ticket:${type}:${i.user.id}`;
  const existing = guild.channels.cache.find((c) => c.topic === topic);
  if (existing) return { existing };

  const F = PermissionsBitField.Flags;
  const view = [F.ViewChannel, F.SendMessages, F.ReadMessageHistory];
  const overwrites = [
    { id: guild.roles.everyone.id, deny: [F.ViewChannel] },
    { id: i.user.id, allow: view },
    { id: client.user.id, allow: [...view, F.ManageChannels] },
  ];
  if (STAFF_ROLE_ID) overwrites.push({ id: STAFF_ROLE_ID, allow: view });

  const channel = await guild.channels.create({
    name: (customName ?? `${type}-${i.user.username}`).toLowerCase().slice(0, 90),
    type: ChannelType.GuildText,
    parent: CATEGORY_ID || null,
    topic,
    permissionOverwrites: overwrites,
  });

  const row = new ActionRowBuilder();
  if (withPaid) {
    row.addComponents(
      new ButtonBuilder().setCustomId('show_qr').setLabel('QR ชำระเงิน')
        .setEmoji('💳').setStyle(ButtonStyle.Primary),
    );
    if (REQUIRE_SLIP_BUTTON) {
      row.addComponents(
        new ButtonBuilder().setCustomId('send_slip').setLabel('ส่งสลิป')
          .setEmoji('🧾').setStyle(ButtonStyle.Secondary),
      );
    }
    row.addComponents(
      new ButtonBuilder().setCustomId('paid').setLabel('ยืนยันชำระเงิน')
        .setEmoji('✅').setStyle(ButtonStyle.Success),
    );
  }
  row.addComponents(new ButtonBuilder().setCustomId('close').setLabel('ปิดห้อง')
    .setEmoji('🔒').setStyle(ButtonStyle.Danger));

  const message = await channel.send({
    content: `${i.user} ${STAFF_ROLE_ID ? `<@&${STAFF_ROLE_ID}>` : ''}`,
    embeds: [embed],
    components: [row],
  });
  return { channel, message };
}

const isStaff = (m) =>
  m.permissions.has(PermissionFlagsBits.Administrator) || (STAFF_ROLE_ID && m.roles.cache.has(STAFF_ROLE_ID));

// ====== ระบบสลิป ======
const findOrderByChannel = (cid) => loadOrders().find((o) => o.channelId === cid);
function updateOrder(id, patch) {
  const orders = loadOrders();
  const o = orders.find((x) => x.id === id);
  if (o) Object.assign(o, patch);
  saveOrders(orders);
  return o;
}
const closeRow = () => new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId('close').setLabel('ปิดห้อง').setEmoji('🔒').setStyle(ButtonStyle.Danger),
);

// ====== ตรวจ MiniQR สลิปธนาคารไทยในบอทเอง (ฟรี 100% — เช็กสลิปจริง + ธนาคาร + เลขอ้างอิง + กันสลิปซ้ำ) ======
const THAI_BANKS = {
  '002': 'ธนาคารกรุงเทพ (BBL)',
  '004': 'ธนาคารกสิกรไทย (KBANK)',
  '006': 'ธนาคารกรุงไทย (KTB)',
  '011': 'ธนาคารทหารไทยธนชาต (ttb)',
  '014': 'ธนาคารไทยพาณิชย์ (SCB)',
  '017': 'ซิตี้แบงก์ (CITI)',
  '020': 'สแตนดาร์ดชาร์เตอร์ด (SCBT)',
  '022': 'ธนาคารซีไอเอ็มบี ไทย (CIMB)',
  '024': 'ธนาคารยูโอบี (UOB)',
  '025': 'ธนาคารกรุงศรีอยุธยา (BAY)',
  '030': 'ธนาคารออมสิน (GSB)',
  '033': 'ธนาคารอาคารสงเคราะห์ (GHB)',
  '034': 'ธ.ก.ส. (BAAC)',
  '066': 'ธนาคารอิสลามแห่งประเทศไทย (ISBT)',
  '067': 'ธนาคารทิสโก้ (TISCO)',
  '069': 'ธนาคารเกียรตินาคินภัทร (KKP)',
  '070': 'ธนาคารไอซีบีซี ไทย (ICBC)',
  '071': 'ธนาคารไทยเครดิต (TCRB)',
  '073': 'ธนาคารแลนด์ แอนด์ เฮ้าส์ (LHB)',
};

function crc16Ccitt(str) {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i += 1) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j += 1) {
      crc = (crc & 0x8000) ? (((crc << 1) ^ 0x1021) & 0xffff) : ((crc << 1) & 0xffff);
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function parseEmvTlv(str) {
  const tags = {};
  let i = 0;
  while (i < str.length) {
    if (i + 4 > str.length) return { ok: false, tags };
    const tag = str.slice(i, i + 2);
    const lenStr = str.slice(i + 2, i + 4);
    if (!/^\d{2}$/.test(lenStr)) return { ok: false, tags };
    const len = Number(lenStr);
    const start = i + 4;
    const end = start + len;
    if (end > str.length) return { ok: false, tags };
    tags[tag] = str.slice(start, end);
    i = end;
  }
  return { ok: Object.keys(tags).length > 0, tags };
}

function parseThaiSlipMiniQr(payload) {
  const trimmed = String(payload || '').trim();
  if (!trimmed) return { ok: false, reason: 'not_bank_slip', message: 'ไม่พบข้อมูลใน QR Code' };

  const top = parseEmvTlv(trimmed);
  if (!top.ok) return { ok: false, reason: 'not_bank_slip', message: 'QR ในรูปไม่ใช่สลิปโอนเงินธนาคารไทย' };
  if (top.tags['00'] === '01') {
    return { ok: false, reason: 'promptpay_qr', message: 'นี่เป็น QR สำหรับชำระเงิน ไม่ใช่สลิปโอนเงิน' };
  }
  if (top.tags['91']) {
    const expected = crc16Ccitt(trimmed.slice(0, -4));
    if (expected !== top.tags['91'].toUpperCase()) {
      return { ok: false, reason: 'bad_crc', message: 'ข้อมูล QR บนสลิปไม่ถูกต้อง (CRC ไม่ผ่าน)' };
    }
  }
  if (!top.tags['00']) {
    return { ok: false, reason: 'not_bank_slip', message: 'QR ในรูปไม่ใช่สลิปโอนเงินธนาคารไทย' };
  }
  const sub = parseEmvTlv(top.tags['00']);
  const bankCode = sub.ok ? sub.tags['01'] : null;
  const transRef = sub.ok ? sub.tags['02'] : null;
  if (!bankCode || !/^\d{3}$/.test(bankCode) || !transRef || transRef.length < 6) {
    return { ok: false, reason: 'not_bank_slip', message: 'QR ในรูปไม่ใช่สลิปโอนเงินธนาคารไทย' };
  }
  return {
    ok: true,
    bankCode,
    bankName: THAI_BANKS[bankCode] || `รหัสธนาคาร ${bankCode}`,
    transRef,
    countryCode: top.tags['51'] || 'TH',
    raw: trimmed,
  };
}

function decodeBufferToRgba(buf) {
  if (!buf || buf.length < 8) return null;
  try {
    if (PNG && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      const parsed = PNG.sync.read(buf);
      return { width: parsed.width, height: parsed.height, data: new Uint8ClampedArray(parsed.data) };
    }
    if (jpegJs && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      const decoded = jpegJs.decode(buf, { useTArray: true, maxMemoryUsageInMB: 256 });
      return { width: decoded.width, height: decoded.height, data: new Uint8ClampedArray(decoded.data) };
    }
  } catch (err) {
    console.warn('[slip-local] decode failed:', err.message);
  }
  return null;
}

function cropRgba(img, x, y, w, h) {
  const cx = Math.max(0, Math.floor(x));
  const cy = Math.max(0, Math.floor(y));
  const cw = Math.min(img.width - cx, Math.floor(w));
  const ch = Math.min(img.height - cy, Math.floor(h));
  if (cw <= 0 || ch <= 0) return null;
  const out = new Uint8ClampedArray(cw * ch * 4);
  for (let row = 0; row < ch; row += 1) {
    const srcStart = ((cy + row) * img.width + cx) * 4;
    out.set(img.data.subarray(srcStart, srcStart + cw * 4), row * cw * 4);
  }
  return { width: cw, height: ch, data: out };
}

function downscaleRgba2x(img) {
  const nw = Math.floor(img.width / 2);
  const nh = Math.floor(img.height / 2);
  if (nw <= 0 || nh <= 0) return null;
  const out = new Uint8ClampedArray(nw * nh * 4);
  for (let y = 0; y < nh; y += 1) {
    for (let x = 0; x < nw; x += 1) {
      const di = (y * nw + x) * 4;
      const si = ((y * 2) * img.width + (x * 2)) * 4;
      out[di] = img.data[si];
      out[di + 1] = img.data[si + 1];
      out[di + 2] = img.data[si + 2];
      out[di + 3] = img.data[si + 3];
    }
  }
  return { width: nw, height: nh, data: out };
}

function scanQrMultiPass(img) {
  if (!img || !jsQR) return null;
  const candidates = [
    img,
    cropRgba(img, 0, img.height * 0.45, img.width, img.height * 0.55),
    cropRgba(img, img.width * 0.4, img.height * 0.45, img.width * 0.6, img.height * 0.55),
    img.width > 900 ? downscaleRgba2x(img) : null,
  ].filter(Boolean);

  for (const c of candidates) {
    const hit = jsQR(c.data, c.width, c.height, { inversionAttempts: 'attemptBoth' });
    if (hit?.data) return hit.data;
  }
  return null;
}

async function fetchBufferWithTimeout(url, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function verifySlipLocal(url) {
  if (!jsQR || (!jpegJs && !PNG)) {
    return { ok: false, reason: 'unavailable', message: 'โมดูลอ่าน QR ยังไม่ได้ติดตั้ง', imageBuffer: null };
  }
  const buf = await fetchBufferWithTimeout(url);
  if (!buf) {
    return { ok: false, reason: 'fetch_failed', message: 'ไม่สามารถดาวน์โหลดรูปสลิปเพื่อตรวจสอบได้', imageBuffer: null };
  }
  let usableBuf = buf;
  let img = decodeBufferToRgba(buf);
  if (!img && /^https:\/\/(cdn\.discordapp\.com|media\.discordapp\.net)\//i.test(url)) {
    try {
      const u = new URL(url);
      u.hostname = 'media.discordapp.net';
      u.searchParams.set('format', 'png');
      const pngBuf = await fetchBufferWithTimeout(u.toString());
      if (pngBuf) {
        const pngImg = decodeBufferToRgba(pngBuf);
        if (pngImg) {
          img = pngImg;
          usableBuf = pngBuf;
        }
      }
    } catch {}
  }
  if (!img) {
    return { ok: false, reason: 'decode_failed', message: 'ไม่สามารถอ่านรูปแบบไฟล์รูปสลิปนี้ได้', imageBuffer: null };
  }
  const qrText = scanQrMultiPass(img);
  if (!qrText) {
    return { ok: false, reason: 'no_qr', message: 'ไม่พบ QR Code บนรูปสลิป (รูปอาจเบลอหรือถูกตัดขอบ)', imageBuffer: usableBuf };
  }
  const parsed = parseThaiSlipMiniQr(qrText);
  if (parsed.ok) {
    console.log(`[slip-local] ok bank=${parsed.bankCode} ref=${parsed.transRef}`);
  } else {
    console.log(`[slip-local] rejected reason=${parsed.reason}`);
  }
  return { ...parsed, imageBuffer: usableBuf };
}

// ====== OCR อ่านยอดเงินและชื่อผู้รับจากรูปสลิป (tesseract.js ฟรีในบอท — ใช้ช่วยคัดกรองเท่านั้น ยังต้องให้แอดมินเช็กเงินเข้าจริง) ======
const OCR_CACHE_DIR = dataPath('ocr-cache');
const OCR_IDLE_MS = 2 * 60 * 1000;
let ocrWorker = null;
let ocrIdleTimer = null;
let ocrQueue = Promise.resolve();

const normalizeOcrText = (str) => String(str || '').toLowerCase().replace(/\s+/g, '');

function getReceiverKeywords() {
  if (RECEIVER_MATCH?.trim()) {
    return RECEIVER_MATCH.split(',').map((s) => s.trim()).filter((s) => s.length >= 2);
  }
  if (PROMPTPAY_NAME?.trim()) {
    const cleaned = PROMPTPAY_NAME
      .replace(/\b(mr|mrs|ms|miss)\.?\b/gi, ' ')
      .replace(/(นางสาว|นาย|นาง|น\.ส\.|ด\.ช\.|ด\.ญ\.)/g, ' ')
      .replace(/[()[\]{},.;:]/g, ' ');
    return [...new Set(cleaned.split(/\s+/).map((s) => s.trim()).filter((s) => s.length >= 3))];
  }
  return [];
}

function extractAmountsFromOcr(text) {
  const src = String(text || '');
  const found = [];
  const decRegex = /\b(\d{1,3}(?:,\d{3})*|\d+)\s*\.\s*(\d{2})\b/g;
  let m;
  while ((m = decRegex.exec(src)) !== null) {
    const val = Number(`${m[1].replace(/,/g, '')}.${m[2]}`);
    if (Number.isFinite(val) && val > 0) found.push(val);
  }
  if (found.length === 0) {
    const labelRegex = /(?:จำนวน(?:เงิน)?|ยอด(?:โอน|เงิน)?|amount|฿)\s*[:.]?\s*(\d{1,3}(?:,\d{3})*|\d+)|(\d{1,3}(?:,\d{3})*|\d+)\s*(?:บาท|thb|฿)/gi;
    while ((m = labelRegex.exec(src)) !== null) {
      const raw = (m[1] || m[2] || '').replace(/,/g, '');
      const val = Number(raw);
      if (Number.isFinite(val) && val > 0) found.push(val);
    }
  }
  return [...new Set(found)];
}

async function resetOcrWorker() {
  if (ocrIdleTimer) { clearTimeout(ocrIdleTimer); ocrIdleTimer = null; }
  const w = ocrWorker;
  ocrWorker = null;
  if (w) await w.terminate().catch(() => {});
}

async function getOcrWorker() {
  if (ocrWorker) return ocrWorker;
  fs.mkdirSync(OCR_CACHE_DIR, { recursive: true });
  ocrWorker = await createOcrWorker(['tha', 'eng'], 1, { cachePath: OCR_CACHE_DIR });
  return ocrWorker;
}

function recognizeBufferText(buf, timeoutMs = 25000) {
  const run = async () => {
    if (ocrIdleTimer) { clearTimeout(ocrIdleTimer); ocrIdleTimer = null; }
    let timer = null;
    try {
      const worker = await getOcrWorker();
      const timeoutPromise = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('OCR timeout')), timeoutMs);
      });
      const ret = await Promise.race([worker.recognize(buf), timeoutPromise]);
      ocrIdleTimer = setTimeout(() => { resetOcrWorker().catch(() => {}); }, OCR_IDLE_MS);
      return ret?.data?.text || '';
    } catch (err) {
      await resetOcrWorker();
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }
  };
  const job = ocrQueue.then(run, run);
  ocrQueue = job.catch(() => {});
  return job;
}

async function ocrVerifySlip(buf, expectedPrice) {
  if (!createOcrWorker) return { ok: false, reason: 'unavailable', message: 'โมดูล OCR (tesseract.js) ยังไม่ได้ติดตั้ง' };
  if (!buf) return { ok: false, reason: 'no_buffer', message: 'ไม่พบไฟล์รูปสำหรับอ่าน OCR' };
  try {
    const text = await recognizeBufferText(buf);
    const norm = normalizeOcrText(text);
    const detectedAmounts = extractAmountsFromOcr(text);
    const expected = Number(expectedPrice);
    const matched = Number.isFinite(expected)
      ? detectedAmounts.find((v) => Math.abs(v - expected) < 0.01)
      : undefined;
    const amountOk = !Number.isFinite(expected)
      ? null
      : matched !== undefined ? true
        : detectedAmounts.length > 0 ? false : null;

    const keywords = getReceiverKeywords();
    let receiverOk = null;
    let matchedReceiver = null;
    if (keywords.length > 0) {
      matchedReceiver = keywords.find((kw) => norm.includes(normalizeOcrText(kw))) || null;
      receiverOk = Boolean(matchedReceiver);
    }

    console.log(`[slip-ocr] amountOk=${amountOk} receiverOk=${receiverOk} amounts=${detectedAmounts.join(',')}`);
    return {
      ok: true,
      amountOk,
      matchedAmount: matched ?? null,
      detectedAmounts,
      receiverOk,
      matchedReceiver,
      receiverKeywordsCount: keywords.length,
    };
  } catch (err) {
    console.warn('[slip-ocr] failed:', err.message);
    return { ok: false, reason: 'ocr_error', message: err.message };
  }
}

const PAID = ['paid', 'delivered', 'done'];
// อัปเดตสถานะ โดยไม่เขียนทับถ้าแอดมินยืนยันชำระเงินไปแล้ว (กันสถานะย้อนกลับตอนระบบตรวจสลิปทำงานช้า)
function updateOrderUnlessPaid(id, patch) {
  const orders = loadOrders();
  const o = orders.find((x) => x.id === id);
  if (!o || PAID.includes(o.status)) return false;
  Object.assign(o, patch);
  saveOrders(orders);
  return true;
}
const isPaidNow = (id) => PAID.includes(loadOrders().find((o) => o.id === id)?.status);
// ปุ่มส่งสินค้า/ส่งคีย์ใช้ได้ถ้าชำระแล้ว หรือสถานะค้างที่ review (ปุ่มเหล่านี้โผล่หลังแอดมินกดยืนยันเท่านั้น)
const canDeliver = (o) => !!o && (PAID.includes(o.status) || o.status === 'review');
function healPaid(o) {
  if (o.status !== 'review') return;
  const price = o.price ?? (PRODUCTS.find((p) => p.id === o.productId)?.price ?? LEGACY_PRICES[o.productId]);
  updateOrder(o.id, {
    status: 'paid',
    paidAt: o.paidAt ?? new Date().toISOString(),
    price,
  });
  o.status = 'paid';
}
const COMPLETED_STATUSES = ['delivered', 'done'];
const LEGACY_PRICES = { 'Pet Farm Aqua': 229 };
const BKK_OFFSET_MS = 7 * 60 * 60 * 1000;
const BACKUP_DIR = dataPath('backups');
const TRANSCRIPT_DIR = dataPath('transcripts');
const MAX_BACKUPS = 14;
const closingChannels = new Set();

const pad2 = (n) => String(n).padStart(2, '0');
const toBkkDate = (d = new Date()) => new Date(d.getTime() + BKK_OFFSET_MS);
const bkkDayKey = (d = new Date()) => {
  const b = toBkkDate(d);
  return `${b.getUTCFullYear()}-${pad2(b.getUTCMonth() + 1)}-${pad2(b.getUTCDate())}`;
};
const bkkMonthKey = (d = new Date()) => {
  const b = toBkkDate(d);
  return `${b.getUTCFullYear()}-${pad2(b.getUTCMonth() + 1)}`;
};
const bkkDateTime = (d = new Date()) => {
  const b = toBkkDate(d);
  return `${b.getUTCFullYear()}-${pad2(b.getUTCMonth() + 1)}-${pad2(b.getUTCDate())} ${pad2(b.getUTCHours())}:${pad2(b.getUTCMinutes())}:${pad2(b.getUTCSeconds())}`;
};
const normalizeYear = (y) => (y >= 2400 ? y - 543 : y);
const isValidCalendarDate = (y, m, d) => {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d;
};

function parseDayInput(raw) {
  const s = (raw || '').trim();
  if (!s) return bkkDayKey();
  let y; let m; let d;
  let match = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (match) {
    [y, m, d] = [normalizeYear(Number(match[1])), Number(match[2]), Number(match[3])];
  } else if ((match = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/))) {
    [d, m, y] = [Number(match[1]), Number(match[2]), normalizeYear(Number(match[3]))];
  } else {
    return null;
  }
  return isValidCalendarDate(y, m, d) ? `${y}-${pad2(m)}-${pad2(d)}` : null;
}

function parseMonthInput(raw) {
  const s = (raw || '').trim();
  if (!s) return bkkMonthKey();
  let y; let m;
  let match = s.match(/^(\d{4})[-/](\d{1,2})$/);
  if (match) {
    [y, m] = [normalizeYear(Number(match[1])), Number(match[2])];
  } else if ((match = s.match(/^(\d{1,2})[-/](\d{4})$/))) {
    [m, y] = [Number(match[1]), normalizeYear(Number(match[2]))];
  } else {
    return null;
  }
  return m >= 1 && m <= 12 && y >= 2000 && y <= 2100 ? `${y}-${pad2(m)}` : null;
}

const formatDisplayDate = (key) => { const [y, m, d] = key.split('-'); return `${d}/${m}/${y}`; };
const formatDisplayMonth = (key) => { const [y, m] = key.split('-'); return `${m}/${y}`; };

function getOrderPrice(order) {
  if (typeof order.price === 'number') return order.price;
  return PRODUCTS.find((p) => p.id === order.productId)?.price ?? LEGACY_PRICES[order.productId] ?? 0;
}

function summarizeSales(mode, key) {
  const items = new Map();
  let totalCount = 0;
  let totalRevenue = 0;

  for (const o of loadOrders()) {
    if (!COMPLETED_STATUSES.includes(o.status)) continue;
    const ts = o.deliveredAt || o.keySentAt || o.createdAt;
    if (!ts) continue;
    const dt = new Date(ts);
    if (Number.isNaN(dt.getTime())) continue;
    const orderKey = mode === 'day' ? bkkDayKey(dt) : bkkMonthKey(dt);
    if (orderKey !== key) continue;

    const product = PRODUCTS.find((p) => p.id === o.productId);
    const label = product?.label ?? o.productId;
    const price = getOrderPrice(o);
    const prev = items.get(label) || { label, count: 0, revenue: 0 };
    prev.count += 1;
    prev.revenue += price;
    items.set(label, prev);
    totalCount += 1;
    totalRevenue += price;
  }

  const breakdown = [...items.values()].sort((a, b) => b.revenue - a.revenue || b.count - a.count || a.label.localeCompare(b.label));
  return { totalCount, totalRevenue, breakdown };
}

function buildSalesEmbed(mode, key) {
  const { totalCount, totalRevenue, breakdown } = summarizeSales(mode, key);
  const title = mode === 'day'
    ? `📊 สรุปยอดขายรายวัน (${formatDisplayDate(key)})`
    : `📆 สรุปยอดขายรายเดือน (${formatDisplayMonth(key)})`;
  const listText = breakdown.length
    ? breakdown.map((x) => `• **${x.label}** — ${x.count} ชิ้น (${x.revenue.toLocaleString('en-US')} บาท)`).join('\n')
    : 'ไม่มียอดขายในช่วงเวลานี้';

  return new EmbedBuilder()
    .setTitle(title)
    .setColor(totalCount > 0 ? 0x57f287 : 0x99aab5)
    .addFields(
      { name: '💰 ยอดขายรวม', value: `**${totalRevenue.toLocaleString('en-US')} บาท**`, inline: true },
      { name: '📦 จำนวนที่ขายได้', value: `**${totalCount} ชิ้น**`, inline: true },
      { name: '🧾 รายการสินค้าที่ขายได้', value: listText.slice(0, 1024) },
    )
    .setFooter({ text: 'นับเฉพาะออเดอร์ที่ส่งมอบแล้ว (delivered / done) • เวลาไทย (UTC+7)' })
    .setTimestamp();
}

const salesActionRow = () => new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId('sales_today').setLabel('ยอดวันนี้   ควยเอ').setEmoji('📅').setStyle(ButtonStyle.Primary),
  new ButtonBuilder().setCustomId('sales_yesterday').setLabel('ยอดเมื่อวาน  ควยออมจิน').setEmoji('📆').setStyle(ButtonStyle.Secondary),
  new ButtonBuilder().setCustomId('sales_pick_day').setLabel('เลือกวันที่  Therealpunnawin No1').setEmoji('🔍').setStyle(ButtonStyle.Success),
  new ButtonBuilder().setCustomId('sales_pick_month').setLabel('ดูรายเดือน').setEmoji('📊').setStyle(ButtonStyle.Secondary),
);

async function ensureSalesPanel() {
  if (!SALES_CHANNEL_ID) return;
  const ch = await client.channels.fetch(SALES_CHANNEL_ID).catch(() => null);
  if (!ch) return;
  const msgs = await ch.messages.fetch({ limit: 10 }).catch(() => null);
  const hasButtons = msgs?.some((m) => m.author.id === client.user.id && m.components?.some((r) => r.components?.some((c) => c.customId?.startsWith('sales_'))));
  if (!hasButtons) {
    await ch.send({ embeds: [buildSalesEmbed('day', bkkDayKey())], components: [salesActionRow()] });
  }
}

let midnightTimer = null;
function scheduleMidnightSalesReport() {
  if (midnightTimer) clearTimeout(midnightTimer);
  const now = new Date();
  const bkk = toBkkDate(now);
  const nextMidnightUtcMs = Date.UTC(bkk.getUTCFullYear(), bkk.getUTCMonth(), bkk.getUTCDate() + 1, 0, 0, 5) - BKK_OFFSET_MS;
  const delay = Math.max(1000, nextMidnightUtcMs - now.getTime());

  midnightTimer = setTimeout(async () => {
    try {
      const fireNow = new Date();
      const bkkNow = toBkkDate(fireNow);
      const yesterday = new Date(fireNow.getTime() - 24 * 60 * 60 * 1000);
      const yDayKey = bkkDayKey(yesterday);
      const yMonthKey = bkkMonthKey(yesterday);
      const meta = loadMeta();

      const ch = SALES_CHANNEL_ID ? await client.channels.fetch(SALES_CHANNEL_ID).catch(() => null) : null;
      if (ch) {
        if (meta.lastDailySent !== yDayKey) {
          await ch.send({ embeds: [buildSalesEmbed('day', yDayKey)], components: [salesActionRow()] });
          saveMeta({ lastDailySent: yDayKey });
        }
        if (bkkNow.getUTCDate() === 1 && meta.lastMonthlySent !== yMonthKey) {
          await ch.send({ embeds: [buildSalesEmbed('month', yMonthKey)], components: [salesActionRow()] });
          saveMeta({ lastMonthlySent: yMonthKey });
        }
      }

      if (meta.lastBackupSent !== yDayKey) {
        await backupOrders(yDayKey, true);
        saveMeta({ lastBackupSent: yDayKey });
      }
    } catch (err) {
      console.error('midnight sales report error:', err);
    } finally {
      scheduleMidnightSalesReport();
    }
  }, delay);
}

// ====== สำรองข้อมูล orders.json ======
async function backupOrders(dateKey = bkkDayKey(), sendToDiscord = false) {
  if (!fs.existsSync(DB)) return null;
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const fileName = `orders-${dateKey}.json`;
  const dest = path.join(BACKUP_DIR, fileName);
  fs.copyFileSync(DB, dest);

  const files = fs.readdirSync(BACKUP_DIR).filter((f) => /^orders-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
  while (files.length > MAX_BACKUPS) {
    fs.unlinkSync(path.join(BACKUP_DIR, files.shift()));
  }

  if (sendToDiscord && LOG_CHANNEL_ID) {
    const ch = await client.channels.fetch(LOG_CHANNEL_ID).catch(() => null);
    if (ch) {
      const count = loadOrders().length;
      await ch.send({
        content: `💾 สำรองข้อมูล \`orders.json\` ประจำวันที่ ${formatDisplayDate(dateKey)} (${count} ออเดอร์)`,
        files: [new AttachmentBuilder(dest, { name: fileName })],
        allowedMentions: { parse: [] },
      }).catch(console.error);
    }
  }
  return dest;
}

// ====== บันทึกประวัติแชท (Transcript) ก่อนลบห้อง ======
async function fetchAllMessages(channel, maxMessages = 1000) {
  const collected = [];
  let before;
  while (collected.length < maxMessages) {
    const batch = await channel.messages.fetch({ limit: 100, ...(before ? { before } : {}) });
    if (!batch.size) break;
    collected.push(...batch.values());
    if (batch.size < 100) break;
    before = batch.last().id;
  }
  return collected.reverse();
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeHttpUrl(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url.trim());
}

function isImageAttachment(att) {
  if (!att) return false;
  if (typeof att.contentType === 'string' && att.contentType.toLowerCase().startsWith('image/')) return true;
  return /\.(png|jpe?g|gif|webp|bmp)$/i.test(att.name || '');
}

function guessImageMime(att) {
  if (typeof att?.contentType === 'string' && att.contentType.toLowerCase().startsWith('image/')) {
    return att.contentType.split(';')[0].trim().toLowerCase();
  }
  const ext = (att?.name || '').split('.').pop()?.toLowerCase();
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'bmp') return 'image/bmp';
  return 'image/png';
}

async function fetchImageAsDataUri(url, mime, maxBytes) {
  if (!isSafeHttpUrl(url) || maxBytes <= 0) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const lenHeader = Number(res.headers.get('content-length') || 0);
    if (lenHeader > 0 && lenHeader > maxBytes) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > maxBytes) return null;
    const dataUri = `data:${mime};base64,${buf.toString('base64')}`;
    return { dataUri, bytes: buf.length };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function buildTranscriptHtml({ channel, order, closedBy, messages, embeddedMap, skippedImages }) {
  const closedAt = bkkDateTime();
  const embeddedCount = embeddedMap ? embeddedMap.size : 0;

  const metaItems = [
    ['ห้อง', `#${channel.name}`],
    ['Channel ID', channel.id],
    ['Topic', channel.topic || '-'],
    ...(order ? [['ออเดอร์', `#${order.id} | ${order.productId} | ${order.status} | User: ${order.userId}`]] : []),
    ['ปิดโดย', `${closedBy.tag} (${closedBy.id})`],
    ['ปิดเมื่อ', `${closedAt} (UTC+7)`],
    ['ข้อความทั้งหมด', `${messages.length} ข้อความ`],
    ['รูปภาพที่ฝังในไฟล์', skippedImages > 0 ? `${embeddedCount} รูป (ข้าม ${skippedImages} รูปเนื่องจากเกินขนาด/โหลดไม่ได้)` : `${embeddedCount} รูป`],
  ].map(([k, v]) => `<div class="meta-row"><span class="meta-key">${escapeHtml(k)}:</span> <span class="meta-val">${escapeHtml(v)}</span></div>`).join('\n');

  const messagesHtml = messages.map((m) => {
    const authorName = m.author?.tag || m.author?.username || 'Unknown';
    const authorId = m.author?.id || '-';
    const botBadge = m.author?.bot ? '<span class="bot-badge">BOT</span>' : '';
    const timeStr = bkkDateTime(m.createdAt);
    const contentHtml = m.content
      ? `<div class="content">${escapeHtml(m.content)}</div>`
      : '';

    const embedsHtml = (m.embeds || []).map((e) => {
      const titleHtml = e.title ? `<div class="embed-title">${escapeHtml(e.title)}</div>` : '';
      const descHtml = e.description ? `<div class="embed-desc">${escapeHtml(e.description)}</div>` : '';
      const fieldsHtml = (e.fields || []).length
        ? `<div class="embed-fields">${e.fields.map((f) => `<div class="embed-field"><div class="embed-field-name">${escapeHtml(f.name)}</div><div class="embed-field-val">${escapeHtml(f.value)}</div></div>`).join('')}</div>`
        : '';
      const borderColor = typeof e.color === 'number' ? `#${e.color.toString(16).padStart(6, '0')}` : '#5865f2';
      if (!titleHtml && !descHtml && !fieldsHtml) return '';
      return `<div class="embed" style="border-left-color:${borderColor}">${titleHtml}${descHtml}${fieldsHtml}</div>`;
    }).join('');

    const attachmentsHtml = [...(m.attachments?.values?.() || [])].map((a) => {
      const key = `${m.id}:${a.id || a.url}`;
      const attName = a.name || 'file';
      const safeHref = isSafeHttpUrl(a.url) ? `<a href="${escapeHtml(a.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(attName)}</a>` : escapeHtml(attName);
      if (embeddedMap && embeddedMap.has(key)) {
        return `<div class="attachment img-wrap"><img src="${embeddedMap.get(key)}" alt="${escapeHtml(attName)}" loading="lazy" onclick="openLightbox(this.src, this.alt)"><div class="att-caption">🖼️ ${escapeHtml(attName)} (ฝังในไฟล์แล้ว ดูได้ถาวร)</div></div>`;
      }
      if (isImageAttachment(a)) {
        return `<div class="attachment fallback">🖼️ รูปภาพ: ${safeHref} <span class="warn">(ไม่ได้ฝังในไฟล์ — เกินขีดจำกัดขนาดหรือโหลดไม่สำเร็จ)</span></div>`;
      }
      return `<div class="attachment fallback">📎 ไฟล์แนบ: ${safeHref}</div>`;
    }).join('');

    const emptyHtml = (!contentHtml && !embedsHtml && !attachmentsHtml) ? '<div class="content muted">(ไม่มีข้อความ)</div>' : '';

    return `<div class="msg">
      <div class="msg-head">
        <span class="author">${escapeHtml(authorName)}</span>${botBadge}
        <span class="author-id">(${escapeHtml(authorId)})</span>
        <span class="time">${escapeHtml(timeStr)}</span>
      </div>
      ${contentHtml}${embedsHtml}${attachmentsHtml}${emptyHtml}
    </div>`;
  }).join('\n');

  return `<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Transcript - #${escapeHtml(channel.name)}</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 24px 16px 48px; background: #1e1f22; color: #dbdee1; font-family: "Segoe UI", Tahoma, "Noto Sans Thai", sans-serif; line-height: 1.5; }
  .wrap { max-width: 920px; margin: 0 auto; }
  .header { background: #2b2d31; border: 1px solid #3f4147; border-radius: 10px; padding: 18px 20px; margin-bottom: 18px; }
  .header h1 { margin: 0 0 12px; font-size: 20px; color: #f2f3f5; }
  .meta-row { font-size: 13px; margin: 3px 0; word-break: break-word; }
  .meta-key { color: #949ba4; font-weight: 600; display: inline-block; min-width: 130px; }
  .meta-val { color: #dbdee1; }
  .msg { background: #2b2d31; border-radius: 8px; padding: 12px 16px; margin-bottom: 10px; border-left: 3px solid #3f4147; }
  .msg-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px; margin-bottom: 4px; }
  .author { color: #f2f3f5; font-weight: 600; font-size: 15px; }
  .bot-badge { background: #5865f2; color: #fff; font-size: 10px; font-weight: 700; padding: 1px 5px; border-radius: 4px; letter-spacing: 0.4px; }
  .author-id { color: #80848e; font-size: 12px; }
  .time { color: #949ba4; font-size: 12px; margin-left: auto; }
  .content { white-space: pre-wrap; word-break: break-word; font-size: 14px; color: #dbdee1; margin-top: 2px; }
  .muted { color: #80848e; font-style: italic; }
  .embed { background: #232428; border-left: 4px solid #5865f2; border-radius: 4px; padding: 10px 14px; margin-top: 8px; max-width: 640px; }
  .embed-title { color: #f2f3f5; font-weight: 600; font-size: 14px; margin-bottom: 4px; }
  .embed-desc { white-space: pre-wrap; word-break: break-word; font-size: 13px; color: #dbdee1; }
  .embed-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 8px; margin-top: 8px; }
  .embed-field-name { color: #f2f3f5; font-weight: 600; font-size: 12px; }
  .embed-field-val { white-space: pre-wrap; word-break: break-word; font-size: 13px; color: #dbdee1; }
  .attachment { margin-top: 8px; }
  .img-wrap img { max-width: 100%; max-height: 460px; border-radius: 6px; border: 1px solid #3f4147; cursor: zoom-in; display: block; background: #1e1f22; }
  .att-caption { font-size: 12px; color: #949ba4; margin-top: 4px; }
  .fallback { background: #232428; border: 1px solid #3f4147; border-radius: 6px; padding: 8px 12px; font-size: 13px; }
  .fallback a { color: #00a8fc; text-decoration: none; word-break: break-all; }
  .fallback a:hover { text-decoration: underline; }
  .warn { color: #f0b232; }
  .lightbox { display: none; position: fixed; inset: 0; background: rgba(0, 0, 0, 0.88); z-index: 9999; align-items: center; justify-content: center; flex-direction: column; padding: 24px; cursor: zoom-out; }
  .lightbox.open { display: flex; }
  .lightbox img { max-width: 96vw; max-height: 86vh; border-radius: 6px; box-shadow: 0 8px 32px rgba(0,0,0,0.6); }
  .lightbox-cap { color: #dbdee1; font-size: 13px; margin-top: 10px; }
</style>
</head>
<body>
<div class="wrap">
  <div class="header">
    <h1>📝 Transcript: #${escapeHtml(channel.name)}</h1>
    ${metaItems}
  </div>
  ${messagesHtml}
</div>
<div id="lightbox" class="lightbox" onclick="closeLightbox()">
  <img id="lightbox-img" src="" alt="">
  <div id="lightbox-cap" class="lightbox-cap"></div>
</div>
<script>
  function openLightbox(src, alt) {
    document.getElementById('lightbox-img').src = src;
    document.getElementById('lightbox-cap').textContent = alt + ' (คลิกที่ใดก็ได้หรือกด Esc เพื่อปิด)';
    document.getElementById('lightbox').classList.add('open');
  }
  function closeLightbox() {
    document.getElementById('lightbox').classList.remove('open');
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeLightbox();
  });
</script>
</body>
</html>`;
}

async function saveChannelTranscript(channel, closedBy) {
  const messages = await fetchAllMessages(channel);
  const order = findOrderByChannel(channel.id);

  const targetChannelId = TRANSCRIPT_CHANNEL_ID || LOG_CHANNEL_ID;
  const logCh = targetChannelId ? await client.channels.fetch(targetChannelId).catch(() => null) : null;
  const uploadLimit = logCh?.guild?.maximumUploadLimit ?? 10 * 1024 * 1024;
  const maxTotalRawBytes = Math.max(1024 * 1024, Math.floor((uploadLimit - 1.5 * 1024 * 1024) / 1.37));
  const maxSingleImageBytes = Math.min(4 * 1024 * 1024, maxTotalRawBytes);

  const embeddedMap = new Map();
  let usedRawBytes = 0;
  let skippedImages = 0;

  for (const m of messages) {
    for (const a of (m.attachments?.values?.() || [])) {
      if (!isImageAttachment(a)) continue;
      const remaining = maxTotalRawBytes - usedRawBytes;
      const allowed = Math.min(maxSingleImageBytes, remaining);
      if (allowed <= 0) { skippedImages += 1; continue; }
      const img = await fetchImageAsDataUri(a.url, guessImageMime(a), allowed);
      if (img) {
        embeddedMap.set(`${m.id}:${a.id || a.url}`, img.dataUri);
        usedRawBytes += img.bytes;
      } else {
        skippedImages += 1;
      }
    }
  }

  let html = buildTranscriptHtml({ channel, order, closedBy, messages, embeddedMap, skippedImages });
  let embeddedCount = embeddedMap.size;
  if (Buffer.byteLength(html, 'utf8') >= uploadLimit - 64 * 1024) {
    const totalImgs = embeddedMap.size + skippedImages;
    html = buildTranscriptHtml({ channel, order, closedBy, messages, embeddedMap: new Map(), skippedImages: totalImgs });
    embeddedCount = 0;
    skippedImages = totalImgs;
  }

  fs.mkdirSync(TRANSCRIPT_DIR, { recursive: true });
  const asciiName = channel.name.replace(/[^a-zA-Z0-9_-]/g, '').replace(/^[-_]+|[-_]+$/g, '').slice(0, 32);
  const fileName = `transcript-${asciiName || channel.id.slice(-6)}-${bkkDayKey()}-${Date.now()}.html`;
  const filePath = path.join(TRANSCRIPT_DIR, fileName);
  fs.writeFileSync(filePath, html, 'utf8');

  if (logCh) {
    const imgFieldText = skippedImages > 0
      ? `${embeddedCount} รูป (ข้าม ${skippedImages} รูป)`
      : `${embeddedCount} รูป`;
    const embed = new EmbedBuilder()
      .setTitle('📝 บันทึกประวัติแชทก่อนปิดห้อง')
      .setColor(0x99aab5)
      .addFields(
        { name: 'ห้อง', value: `#${channel.name}`, inline: true },
        { name: 'ปิดโดย', value: `${closedBy}`, inline: true },
        { name: 'จำนวนข้อความ', value: `${messages.length}`, inline: true },
        { name: 'รูปภาพที่ฝังไว้', value: imgFieldText, inline: true },
        ...(order ? [{ name: 'ออเดอร์', value: `#${order.id} (${order.productId} - ${order.status})` }] : []),
      )
      .setTimestamp();
    await logCh.send({
      embeds: [embed],
      files: [new AttachmentBuilder(filePath, { name: fileName })],
      allowedMentions: { parse: [] },
    }).catch(console.error);
  }
  return filePath;
}

// ====== ซิงค์ฐานข้อมูลบน Discord (ป้องกันข้อมูลหายเมื่อโฮสต์รีเซ็ตไฟล์) ======
const DB_SYNC_TAG = '[ASP_DB_SYNC]';
const STATUS_RANK = { cancelled: -1, pending: 0, review: 1, paid: 2, delivered: 3, done: 4 };
let syncTimer = null;

function resolveProductId(nameOrId) {
  const s = (nameOrId || '').trim();
  return PRODUCTS.find((p) => p.id === s || p.label === s)?.id ?? s;
}

function mergeOrders(baseOrders, incomingOrders) {
  const map = new Map();
  for (const o of baseOrders) {
    if (o?.id) map.set(o.id, { ...o });
  }
  for (const inc of incomingOrders) {
    if (!inc?.id) continue;
    const cur = map.get(inc.id);
    if (!cur) {
      map.set(inc.id, { ...inc });
      continue;
    }
    const curRank = STATUS_RANK[cur.status] ?? 0;
    const incRank = STATUS_RANK[inc.status] ?? 0;
    const mergedDelivered = [...new Set([
      ...(Array.isArray(cur.deliveredProducts) ? cur.deliveredProducts : []),
      ...(Array.isArray(inc.deliveredProducts) ? inc.deliveredProducts : []),
    ])];
    const merged = {
      ...inc,
      ...cur,
      status: incRank > curRank ? inc.status : cur.status,
      price: cur.price ?? inc.price,
      deliveredAt: cur.deliveredAt ?? inc.deliveredAt,
      ...(mergedDelivered.length > 0 ? { deliveredProducts: mergedDelivered } : {}),
      keySentAt: cur.keySentAt ?? inc.keySentAt,
      keySentBy: cur.keySentBy ?? inc.keySentBy,
      slipUrl: cur.slipUrl ?? inc.slipUrl,
      slipRef: cur.slipRef ?? inc.slipRef,
      channelId: cur.channelId ?? inc.channelId,
      messageId: cur.messageId ?? inc.messageId,
      createdAt: cur.createdAt && inc.createdAt
        ? (new Date(cur.createdAt) <= new Date(inc.createdAt) ? cur.createdAt : inc.createdAt)
        : (cur.createdAt || inc.createdAt),
    };
    map.set(inc.id, merged);
  }
  return [...map.values()].sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
}

function scheduleDbSync() {
  if (!LOG_CHANNEL_ID || !client.isReady()) return;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => { syncDbToDiscord().catch((e) => console.error('db sync error:', e)); }, 2000);
}

async function findDbSyncMessage(ch) {
  const pinned = await ch.messages.fetchPinned().catch(() => null);
  const inPinned = pinned?.find((m) => m.author.id === client.user.id && m.content?.startsWith(DB_SYNC_TAG));
  if (inPinned) return inPinned;
  const recent = await ch.messages.fetch({ limit: 50 }).catch(() => null);
  return recent?.find((m) => m.author.id === client.user.id && m.content?.startsWith(DB_SYNC_TAG)) ?? null;
}

async function syncDbToDiscord() {
  if (!LOG_CHANNEL_ID) return false;
  const ch = await client.channels.fetch(LOG_CHANNEL_ID).catch(() => null);
  if (!ch) return false;
  const orders = loadOrders();
  const meta = loadMeta();
  const files = [
    new AttachmentBuilder(Buffer.from(JSON.stringify(orders, null, 2)), { name: 'orders.json' }),
    new AttachmentBuilder(Buffer.from(JSON.stringify(meta)), { name: 'counter.json' }),
  ];
  const content = `${DB_SYNC_TAG} อัปเดตอัตโนมัติ: ${orders.length} ออเดอร์ (${bkkDateTime()} UTC+7) *(ห้ามลบข้อความนี้ ใช้กู้ข้อมูลหลังรีสตาร์ท)*`;
  const existing = await findDbSyncMessage(ch);
  if (existing) {
    await existing.edit({ content, files, allowedMentions: { parse: [] } });
  } else {
    const sent = await ch.send({ content, files, allowedMentions: { parse: [] } });
    await sent.pin().catch(() => {});
  }
  return true;
}

async function syncDbFromDiscord() {
  if (!LOG_CHANNEL_ID) return false;
  const ch = await client.channels.fetch(LOG_CHANNEL_ID).catch(() => null);
  if (!ch) return false;
  const syncMsg = await findDbSyncMessage(ch);
  if (!syncMsg) return false;

  const localOrders = loadOrders();
  const localMeta = loadMeta();
  let remoteOrders = [];
  let remoteMeta = {};

  const ordersAtt = syncMsg.attachments.find((a) => a.name === 'orders.json');
  if (ordersAtt) {
    const res = await fetch(ordersAtt.url).catch(() => null);
    if (res?.ok) {
      const parsed = await res.json().catch(() => null);
      if (Array.isArray(parsed)) remoteOrders = parsed;
    }
  }
  const metaAtt = syncMsg.attachments.find((a) => a.name === 'counter.json');
  if (metaAtt) {
    const res = await fetch(metaAtt.url).catch(() => null);
    if (res?.ok) {
      const parsed = await res.json().catch(() => null);
      if (parsed && typeof parsed === 'object') remoteMeta = parsed;
    }
  }

  const mergedOrders = mergeOrders(localOrders, remoteOrders);
  const mergedMeta = {
    ...remoteMeta,
    ...localMeta,
    admin: Math.max(localMeta.admin || 0, remoteMeta.admin || 0),
    lastDailySent: [localMeta.lastDailySent, remoteMeta.lastDailySent].filter(Boolean).sort().pop(),
    lastMonthlySent: [localMeta.lastMonthlySent, remoteMeta.lastMonthlySent].filter(Boolean).sort().pop(),
    lastBackupSent: [localMeta.lastBackupSent, remoteMeta.lastBackupSent].filter(Boolean).sort().pop(),
  };

  fs.writeFileSync(DB, JSON.stringify(mergedOrders, null, 2));
  fs.writeFileSync(CNT, JSON.stringify(mergedMeta));
  console.log(`ซิงค์ข้อมูลจาก Discord สำเร็จ: ${mergedOrders.length} ออเดอร์`);
  if (mergedOrders.length > remoteOrders.length) {
    await syncDbToDiscord().catch(() => {});
  }
  return true;
}

// ====== กู้คืนออเดอร์ย้อนหลังจากข้อความในห้อง Log ======
function parseOrdersFromLogMessages(messages) {
  const recovered = new Map();
  const upsert = (id, patch) => {
    const cur = recovered.get(id) || { id };
    const curRank = STATUS_RANK[cur.status] ?? -1;
    const nextRank = STATUS_RANK[patch.status] ?? -1;
    recovered.set(id, {
      ...cur,
      ...patch,
      status: nextRank > curRank ? patch.status : cur.status,
      productId: cur.productId || patch.productId,
      price: cur.price ?? patch.price,
      createdAt: cur.createdAt || patch.createdAt,
      deliveredAt: cur.deliveredAt || patch.deliveredAt,
    });
  };

  for (const m of messages) {
    const ts = new Date(m.createdTimestamp).toISOString();
    const content = m.content || '';

    for (const e of m.embeds || []) {
      if (e.title === '🧾 ลูกค้าส่งสลิปโอนเงิน') {
        const fields = Object.fromEntries((e.fields || []).map((f) => [f.name, f.value || '']));
        const id = fields['ออเดอร์']?.replace(/^#/, '').trim();
        const userId = fields['ลูกค้า']?.match(/\d+/)?.[0];
        const productId = resolveProductId(fields['สินค้า']);
        const parsedPrice = parseInt(fields['ยอดที่ต้องชำระ'], 10);
        const price = !Number.isNaN(parsedPrice)
          ? parsedPrice
          : (PRODUCTS.find((p) => p.id === productId)?.price ?? LEGACY_PRICES[productId]);
        const channelId = fields['ห้อง']?.match(/\d+/)?.[0];
        const autoPaid = fields['ผลตรวจ']?.includes('ยืนยันชำระเงินอัตโนมัติ');
        if (id && userId) {
          upsert(id, {
            userId,
            productId,
            price,
            channelId,
            slipUrl: e.image?.url || m.attachments?.first?.()?.url,
            status: autoPaid ? 'paid' : 'review',
            createdAt: ts,
          });
        }
      } else if (e.title === '📝 บันทึกประวัติแชทก่อนปิดห้อง') {
        const orderField = (e.fields || []).find((f) => f.name === 'ออเดอร์')?.value || '';
        const match = orderField.match(/^#([a-z0-9]+) \((.+) - ([a-z]+)\)$/i);
        if (match) {
          const [, id, rawProd, status] = match;
          const productId = resolveProductId(rawProd);
          upsert(id, {
            productId,
            price: PRODUCTS.find((p) => p.id === productId)?.price ?? LEGACY_PRICES[productId],
            status,
            createdAt: ts,
            ...(COMPLETED_STATUSES.includes(status) ? { deliveredAt: ts } : {}),
          });
        }
      }
    }

    let match;
    if ((match = content.match(/✅ ออเดอร์ #([a-z0-9]+) \((.+)\) ของ <@(\d+)> ยืนยันชำระเงิน/))) {
      const [, id, rawProd, userId] = match;
      const productId = resolveProductId(rawProd);
      upsert(id, {
        userId,
        productId,
        price: PRODUCTS.find((p) => p.id === productId)?.price ?? LEGACY_PRICES[productId],
        status: 'paid',
        createdAt: ts,
      });
    } else if ((match = content.match(/📦 .+ ส่ง (.+?) ให้ <@(\d+)> \(ออเดอร์ #([a-z0-9]+)\)/))) {
      const [, rawProd, userId, id] = match;
      const productId = resolveProductId(rawProd);
      upsert(id, {
        userId,
        productId,
        price: PRODUCTS.find((p) => p.id === productId)?.price ?? LEGACY_PRICES[productId],
        status: 'delivered',
        createdAt: ts,
        deliveredAt: ts,
      });
    } else if ((match = content.match(/🔑 .+ ส่งคีย์ให้ <@(\d+)> \(ออเดอร์ #([a-z0-9]+)\)/))) {
      const [, userId, id] = match;
      upsert(id, {
        userId,
        status: 'done',
        createdAt: ts,
        deliveredAt: ts,
        keySentAt: ts,
      });
    }
  }

  return [...recovered.values()].filter((o) => o.userId && o.productId);
}

async function recoverOrdersFromLogChannel() {
  if (!LOG_CHANNEL_ID) return 0;
  const ch = await client.channels.fetch(LOG_CHANNEL_ID).catch(() => null);
  if (!ch) return 0;
  const messages = await fetchAllMessages(ch, 3000);
  const found = parseOrdersFromLogMessages(messages);
  if (!found.length) return 0;
  const merged = mergeOrders(loadOrders(), found);
  fs.writeFileSync(DB, JSON.stringify(merged, null, 2));
  await syncDbToDiscord().catch(() => {});
  return found.length;
}

const staffRow = () => new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId('key').setLabel('ส่งคีย์').setEmoji('🔑').setStyle(ButtonStyle.Primary),
  new ButtonBuilder().setCustomId('send_menu').setLabel('ส่งสินค้า').setEmoji('📦').setStyle(ButtonStyle.Success),
  new ButtonBuilder().setCustomId('close').setLabel('ปิดห้อง').setEmoji('🔒').setStyle(ButtonStyle.Danger),
);

// บันทึกลงห้อง log ของทีมงาน (ถ้าตั้ง LOG_CHANNEL_ID)
async function sendLog(text) {
  if (!LOG_CHANNEL_ID) return;
  const ch = await client.channels.fetch(LOG_CHANNEL_ID).catch(() => null);
  if (ch) await ch.send({ content: text, allowedMentions: { parse: [] } }).catch(console.error);
}

// แจ้งสลิปลงห้อง log: ลูกค้า ออเดอร์ สินค้า ยอด ผลตรวจ + แนบรูปสลิปเก็บไว้ (ไม่หายแม้ห้องออเดอร์ถูกลบ)
async function logSlip(order, product, resultText, color) {
  if (!LOG_CHANNEL_ID) return;
  try {
    const ch = await client.channels.fetch(LOG_CHANNEL_ID).catch(() => null);
    if (!ch) return;
    const embed = new EmbedBuilder()
      .setTitle('🧾 ลูกค้าส่งสลิปโอนเงิน')
      .setColor(color)
      .addFields(
        { name: 'ลูกค้า', value: `<@${order.userId}>`, inline: true },
        { name: 'ออเดอร์', value: `#${order.id}`, inline: true },
        { name: 'สินค้า', value: product?.label ?? order.productId, inline: true },
        { name: 'ยอดที่ต้องชำระ', value: `${product?.price ?? '-'} บาท`, inline: true },
        { name: 'ห้อง', value: `<#${order.channelId}>`, inline: true },
        { name: 'ผลตรวจ', value: resultText },
      )
      .setTimestamp();
    const payload = { embeds: [embed], allowedMentions: { parse: [] } };
    try {
      const res = await fetch(order.slipUrl);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const ext = (order.slipUrl.split('?')[0].split('.').pop() || 'png').toLowerCase().slice(0, 4);
      const name = `slip.${ext}`;
      payload.files = [new AttachmentBuilder(Buffer.from(await res.arrayBuffer()), { name })];
      embed.setImage(`attachment://${name}`);
    } catch {
      embed.setImage(order.slipUrl); // โหลดรูปไม่ได้ ใช้ลิงก์เดิมแทน
    }
    await ch.send(payload);
  } catch (err) {
    console.error('logSlip failed:', err.message);
  }
}

// เมนูเลือกสินค้าที่จะส่ง (แสดงเฉพาะแอดมินแบบ ephemeral ลูกค้าไม่เห็น/ใช้ไม่ได้)
const productMenuRow = (order) => new ActionRowBuilder().addComponents(
  new StringSelectMenuBuilder()
    .setCustomId('deliver_select')
    .setPlaceholder('เลือกสินค้าที่จะส่งให้ลูกค้า')
    .addOptions(PRODUCTS.slice(0, 25).map((p) => ({
      label: p.label,
      value: p.id,
      description: p.id === order.productId ? '⭐ ลูกค้าสั่งซื้อรายการนี้' : `${p.price} บาท`,
    }))),
);

// ให้ยศลูกค้าหลังส่งสินค้า: CUSTOMER_ROLE_ID (ทุกสินค้า) + roleId ของสินค้านั้น (ถ้าใส่ใน PRODUCTS)
// คืนค่า null = ไม่ได้ตั้งยศ, true = ให้แล้ว, false = ให้ไม่สำเร็จ
async function giveRoles(guild, userId, product) {
  const ids = [CUSTOMER_ROLE_ID, product.roleId].filter(Boolean);
  if (!ids.length) return null;
  try {
    const member = await guild.members.fetch(userId);
    await member.roles.add(ids);
    return true;
  } catch (err) {
    console.error('give role failed:', err.message);
    return false;
  }
}

// ส่งไฟล์ zip / ลิงก์ Drive ของสินค้าที่แอดมินเลือก คืน { ok, reason }
async function deliverProduct(channel, userId, product) {
  const d = DELIVERY[product.id] ?? product.delivery;
  const mention = `<@${userId}>`;
  if (!d || d.type === 'none') return { ok: false, reason: `${product.label} ยังไม่ได้ตั้งค่าไฟล์/ลิงก์ ต้องส่งเอง` };
  if (d.type === 'link') {
    await channel.send(`${mention} 📦 ลิงก์สินค้า **${product.label}**\n${d.url}`);
    return { ok: true };
  }
  if (d.type === 'file') {
    const full = [dataPath(d.path), path.join(__dirname, d.path)].find((p) => fs.existsSync(p));
    if (!full) return { ok: false, reason: `ไม่พบไฟล์ ${d.path} บนเซิร์ฟเวอร์` };
    const limit = channel.guild.maximumUploadLimit ?? 10 * 1024 * 1024;
    if (fs.statSync(full).size > limit) return { ok: false, reason: 'ไฟล์ใหญ่เกินขีดจำกัดของ Discord ให้ส่งเป็นลิงก์แทน' };
    await channel.send({
      content: `${mention} 📦 ไฟล์สินค้า **${product.label}**`,
      files: [new AttachmentBuilder(full)],
    });
    return { ok: true };
  }
  return { ok: false, reason: 'ชนิดการส่งไม่ถูกต้อง (ใช้ file / link / none)' };
}

// ส่งคีย์ให้ลูกค้าในห้อง + อัปเดตสถานะ done (ไม่เก็บ/ไม่ log ตัวคีย์)
async function sendKeyToChannel(channel, order, rawKey, sentByLabel, sentByUserId) {
  const key = rawKey.trim().replace(/```/g, "'''");
  await channel.send({
    content: `<@${order.userId}>`,
    embeds: [new EmbedBuilder().setTitle('🔑 คีย์ของคุณ').setDescription('```\n' + key + '\n```')
      .setColor(0xfee75c).setFooter({ text: 'เก็บคีย์ไว้ ห้ามแชร์ให้ผู้อื่น' })],
  });
  // ส่งลิงก์ห้องวิธีใช้งาน/แก้ปัญหาให้ลูกค้าต่อจากคีย์ทันที (เป็นข้อความแยก ไม่ใส่ในแผงออเดอร์)
  await channel.send(
    `📖 วิธีใช้งานเบื้องต้น และวิธีแก้ปัญหา ดูได้ที่ <#${GUIDE_CHANNEL_ID}>`
    + (PANEL_CHANNEL_ID ? `\nถ้ายังแก้ไม่ได้ กดปุ่ม **แจ้งปัญหา** หรือ **Ticket** ที่ <#${PANEL_CHANNEL_ID}>` : ''),
  );
  const nowIso = new Date().toISOString();
  updateOrder(order.id, {
    status: 'done',
    deliveredAt: order.deliveredAt ?? nowIso,
    price: order.price ?? (PRODUCTS.find((p) => p.id === order.productId)?.price ?? 0),
    keySentBy: sentByUserId,
    keySentAt: nowIso,
  });
  await sendLog(`🔑 ${sentByLabel} ส่งคีย์ให้ <@${order.userId}> (ออเดอร์ #${order.id})`);
}

async function notifyStockLevel(productId, remaining, extraNote = '') {
  const label = PRODUCTS.find((p) => p.id === productId)?.label ?? productId;
  const suffix = extraNote ? ` (${extraNote})` : '';
  if (remaining === 0) {
    await sendLog(`🚨 **คีย์หมดสต็อก!** สินค้า **${label}** เหลือ \`0\` คีย์${suffix} (เติมด้วย \`/stock add\` หรือปุ่มเติมคีย์) ${STAFF_ROLE_ID ? `<@&${STAFF_ROLE_ID}>` : ''}`);
  } else if (remaining <= LOW_STOCK_THRESHOLD) {
    await sendLog(`⚠️ **คีย์ใกล้หมด!** สินค้า **${label}** เหลือ \`${remaining}\` คีย์${suffix} (เติมด้วย \`/stock add\` หรือปุ่มเติมคีย์)`);
  }
}

// ยืนยันชำระเงิน -> แก้ข้อความออเดอร์ (ถ้า autoFulfill = true จะส่งสินค้า + ให้ยศ + หยิบคีย์อัตโนมัติ)
async function completePayment(channel, order, by, actorUserId = null, autoFulfill = false) {
  updateOrder(order.id, { status: 'paid' });
  const msg = await channel.messages.fetch(order.messageId).catch(() => null);
  if (msg?.embeds[0]) {
    const embed = EmbedBuilder.from(msg.embeds[0]).setColor(0x57f287).setFooter({ text: `✅ ชำระเงินแล้ว (${by})` });
    await msg.edit({ embeds: [embed], components: [staffRow()] });
  }
  const label = PRODUCTS.find((p) => p.id === order.productId)?.label ?? order.productId;
  await sendLog(`✅ ออเดอร์ #${order.id} (${label}) ของ <@${order.userId}> ยืนยันชำระเงิน (${by})`);

  if (!autoFulfill) {
    await channel.send('✅ ชำระเงินเรียบร้อย รอทีมงานส่งสินค้าให้');
    return { autoKeySent: false, autoDelivered: false, remaining: 0 };
  }

  const product = PRODUCTS.find((p) => p.id === order.productId);
  let autoDelivered = false;
  if (product) {
    const delRes = await deliverProduct(channel, order.userId, product);
    if (delRes.ok) {
      autoDelivered = true;
      const deliveredProducts = [...new Set([...(Array.isArray(order.deliveredProducts) ? order.deliveredProducts : []), product.id])];
      updateOrder(order.id, {
        status: 'delivered',
        deliveredAt: order.deliveredAt ?? new Date().toISOString(),
        price: order.price ?? product.price,
        deliveredProducts,
      });
      order.deliveredProducts = deliveredProducts;
      await sendLog(`📦 ระบบอัตโนมัติ ส่ง ${product.label} ให้ <@${order.userId}> (ออเดอร์ #${order.id})`);
      const roleOk = await giveRoles(channel.guild, order.userId, product);
      if (roleOk !== null) {
        await sendLog(`🏷️ ให้ยศ <@${order.userId}> ${roleOk ? 'สำเร็จ' : 'ไม่สำเร็จ'} (ออเดอร์ #${order.id})`);
      }
    }
  }

  const popped = popKey(order.productId);
  if (popped.key) {
    await sendKeyToChannel(channel, order, popped.key, 'ระบบอัตโนมัติ (โหมด Auto)', actorUserId || client.user.id);
    await notifyStockLevel(order.productId, popped.remaining);
    await refreshAdminPanel().catch(console.error);
    return { autoKeySent: true, autoDelivered, remaining: popped.remaining };
  }

  await notifyStockLevel(order.productId, 0, `ออเดอร์ #${order.id} รอแอดมินส่งคีย์เอง`);
  await channel.send(`✅ ชำระเงินเรียบร้อยแล้ว แต่คีย์ในสต็อกหมดชั่วคราว รอทีมงานส่งคีย์ให้ภายหลัง ${STAFF_ROLE_ID ? `<@&${STAFF_ROLE_ID}>` : ''}`);
  await refreshAdminPanel().catch(console.error);
  return { autoKeySent: false, autoDelivered, remaining: 0 };
}

// ลูกค้าแนบรูปในห้องออเดอร์ -> บอทถามให้กดยืนยัน (มี log [slip] ไว้ debug)
client.on('messageCreate', async (m) => {
  try {
    if (m.author.bot || !m.guild) return;
    const topic = m.channel.topic;
    if (!topic?.startsWith('ticket:order:')) return;
    console.log('[slip] msg', m.channel.id, 'topic=', topic, 'author=', m.author.id, 'files=', m.attachments.size);
    if (topic.split(':')[2] !== m.author.id) return console.log('[slip] ไม่ใช่เจ้าของห้อง');
    const img = m.attachments.find((a) => a.contentType?.startsWith('image/'));
    if (!img) return console.log('[slip] ไม่มีรูป', [...m.attachments.values()].map((a) => a.contentType));
    const order = findOrderByChannel(m.channel.id);
    if (!order) return console.log('[slip] หา order ไม่เจอ');
    if (PAID.includes(order.status)) return console.log('[slip] ออเดอร์จ่ายแล้ว', order.status);
    // ลูกค้ายังไม่ได้กดปุ่ม ส่งสลิป -> ไม่ตอบรูปอื่น (ห้องเก่าที่ไม่มี flag จะทำงานแบบเดิม)
    if (REQUIRE_SLIP_BUTTON && order.awaitingSlip === false) return console.log('[slip] ลูกค้ายังไม่ได้กดปุ่ม ส่งสลิป');
    updateOrder(order.id, { slipUrl: img.url });
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('slip_confirm').setLabel('ยืนยันส่งสลิป').setEmoji('🧾').setStyle(ButtonStyle.Success),
    );
    await m.reply({ content: 'ได้รับรูปแล้ว ตรวจให้แน่ใจว่าเป็นสลิปที่ถูกต้อง แล้วกดปุ่มด้านล่างเพื่อยืนยัน', components: [row] });
  } catch (err) { console.error('[slip] error', err); }
});

client.on('interactionCreate', async (i) => {
  try {
    // /setup (สำรอง) -> โพสต์แผงในห้องนี้
    if (i.isChatInputCommand() && i.commandName === 'setup') {
      await postPanel(i.channel);
      return i.reply({ content: 'อัปเดตแผงแล้ว ✅', ephemeral: true });
    }

    // /setup-redownload -> โพสต์/อัปเดตแผงกดรับไฟล์ใหม่สำหรับลูกค้าในห้องนี้
    if (i.isChatInputCommand() && i.commandName === 'setup-redownload') {
      await postRedownloadPanel(i.channel);
      return i.reply({ content: 'ส่ง/อัปเดตแผงรับไฟล์ใหม่ในห้องนี้แล้ว ✅', ephemeral: true });
    }

    // /sales -> ดูสรุปยอดขายรายวัน/รายเดือน (เฉพาะทีมงาน)
    if (i.isChatInputCommand() && i.commandName === 'sales') {
      if (!isStaff(i.member)) return i.reply({ content: 'เฉพาะทีมงานเท่านั้น', ephemeral: true });
      const dateRaw = i.options.getString('date');
      const monthRaw = i.options.getString('month');
      if (dateRaw) {
        const dayKey = parseDayInput(dateRaw);
        if (!dayKey) return i.reply({ content: '⚠️ รูปแบบวันที่ไม่ถูกต้อง (ตัวอย่าง: `2026-12-06` หรือ `06/12/2026`)', ephemeral: true });
        return i.reply({ embeds: [buildSalesEmbed('day', dayKey)], components: [salesActionRow()], ephemeral: true });
      }
      if (monthRaw) {
        const monthKey = parseMonthInput(monthRaw);
        if (!monthKey) return i.reply({ content: '⚠️ รูปแบบเดือนไม่ถูกต้อง (ตัวอย่าง: `2026-12` หรือ `12/2026`)', ephemeral: true });
        return i.reply({ embeds: [buildSalesEmbed('month', monthKey)], components: [salesActionRow()], ephemeral: true });
      }
      return i.reply({ embeds: [buildSalesEmbed('day', bkkDayKey())], components: [salesActionRow()], ephemeral: true });
    }

    // /recover -> กู้คืนออเดอร์จากห้อง Log หรือจากไฟล์แนบ (เฉพาะทีมงาน)
    if (i.isChatInputCommand() && i.commandName === 'recover') {
      if (!isStaff(i.member)) return i.reply({ content: 'เฉพาะทีมงานเท่านั้น', ephemeral: true });
      await i.deferReply({ ephemeral: true });
      const fileAtt = i.options.getAttachment('file');
      if (fileAtt) {
        const res = await fetch(fileAtt.url).catch(() => null);
        const imported = res?.ok ? await res.json().catch(() => null) : null;
        if (!Array.isArray(imported)) {
          return i.editReply('⚠️ ไฟล์ที่แนบไม่ใช่รูปแบบ `orders.json` ที่ถูกต้อง');
        }
        const merged = mergeOrders(loadOrders(), imported);
        fs.writeFileSync(DB, JSON.stringify(merged, null, 2));
        await syncDbToDiscord().catch(() => {});
        return i.editReply(`✅ นำเข้าและรวมข้อมูลจากไฟล์สำเร็จ (${imported.length} รายการ, รวมทั้งหมด ${merged.length} ออเดอร์)`);
      }
      const foundCount = await recoverOrdersFromLogChannel();
      const total = loadOrders().length;
      return i.editReply(foundCount > 0
        ? `✅ กู้คืนข้อมูลจากห้อง Log สำเร็จ (พบ ${foundCount} รายการ, รวมทั้งหมดในระบบ ${total} ออเดอร์)`
        : `ℹ️ ไม่พบรายการใหม่เพิ่มในห้อง Log (มีทั้งหมด ${total} ออเดอร์)`);
    }

    // /stock -> จัดการสต็อกคีย์อัตโนมัติ (เฉพาะทีมงาน)
    if (i.isChatInputCommand() && i.commandName === 'stock') {
      if (!isStaff(i.member)) return i.reply({ content: 'เฉพาะทีมงานเท่านั้น', ephemeral: true });
      const sub = i.options.getSubcommand();
      if (sub === 'view') {
        return i.reply({ embeds: [buildStockEmbed()], ephemeral: true });
      }
      const productId = i.options.getString('product');
      const product = PRODUCTS.find((p) => p.id === productId);
      const label = product?.label ?? productId;
      if (sub === 'add') {
        return i.showModal(buildStockAddModal(productId, label));
      }
      if (sub === 'clear') {
        const removed = clearKeys(productId);
        await refreshAdminPanel().catch(console.error);
        await sendLog(`🗑️ ${i.user.username} ล้างสต็อกคีย์ของ ${label} (${removed} คีย์)`);
        return i.reply({
          content: `🗑️ ล้างคีย์ของ **${label}** ออกแล้ว \`${removed}\` คีย์`,
          embeds: [buildStockEmbed()],
          ephemeral: true,
        });
      }
    }

    if (i.isButton()) {
      switch (i.customId) {
        case 'buy': {
          const menu = new StringSelectMenuBuilder()
            .setCustomId('select_product')
            .setPlaceholder('เลือกสินค้า')
            .addOptions(PRODUCTS.map((p) => ({
              label: p.label,
              value: p.id,
              description: `${p.price} บาท`,
            })));
          return i.reply({
            content: 'เลือกสินค้าที่ต้องการ ',
            components: [new ActionRowBuilder().addComponents(menu)],
            ephemeral: true,
          });
        }

        case 'prices': {
          const lines = PRODUCTS.map((p) => `**${p.label}** - ${p.price} บาท`).join('\n');
          return i.reply({
            embeds: [new EmbedBuilder().setTitle(' ราคาสินค้า').setDescription(lines).setColor(0xfee75c)],
            ephemeral: true,
          });
        }

        case 'myorders': {
          const mine = loadOrders().filter((o) => o.userId === i.user.id).slice(-10).reverse();
          const body = mine.length
            ? mine.map((o) => {
              const p = PRODUCTS.find((x) => x.id === o.productId);
              const st = { paid: '✅ ชำระแล้ว', delivered: '📦 ส่งสินค้าแล้ว', done: '🎉 ส่งมอบครบแล้ว', review: '🔎 รอทีมงานตรวจสลิป' }[o.status] ?? '⏳ รอชำระ';
              return `**#${o.id}** ${p?.label ?? o.productId} - ${st}`;
            }).join('\n')
            : 'ยังไม่มีออเดอร์';
          return i.reply({
            embeds: [new EmbedBuilder().setTitle('ออเดอร์ของคุณ').setDescription(body).setColor(0x5865f2)],
            ephemeral: true,
          });
        }



        case 'support': {
          const existing = i.guild.channels.cache.find((c) => c.topic === `ticket:support:${i.user.id}`);
          if (existing) {
            return i.reply({ content: `คุณมีห้องแจ้งปัญหาที่เปิดอยู่แล้ว: ${existing}`, ephemeral: true });
          }
          const modal = new ModalBuilder().setCustomId('report_modal').setTitle('แจ้งปัญหา').addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('subject').setLabel('หัวข้อปัญหา')
                .setStyle(TextInputStyle.Short).setMaxLength(100).setRequired(true),
            ),
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('order').setLabel('เลขออเดอร์ (ถ้ามี)')
                .setStyle(TextInputStyle.Short).setMaxLength(30).setRequired(false),
            ),
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('detail').setLabel('รายละเอียด')
                .setStyle(TextInputStyle.Paragraph).setMaxLength(1000).setRequired(true),
            ),
          );
          return i.showModal(modal);
        }

        case 'send_slip': {
          const order = findOrderByChannel(i.channel.id);
          if (!order) return i.reply({ content: 'ไม่พบออเดอร์ของห้องนี้', ephemeral: true });
          if (i.user.id !== order.userId) return i.reply({ content: 'เฉพาะเจ้าของออเดอร์เท่านั้น', ephemeral: true });
          if (PAID.includes(order.status)) return i.reply({ content: 'ออเดอร์นี้ชำระแล้ว', ephemeral: true });
          updateOrder(order.id, { awaitingSlip: true });
          return i.reply({ content: '🧾 ส่งรูปสลิปโอนเงินในห้องนี้ได้เลย (ส่งเฉพาะสลิป)', ephemeral: true });
        }

        case 'show_qr': {
          const order = findOrderByChannel(i.channel.id);
          if (!order) return i.reply({ content: 'ไม่พบออเดอร์ของห้องนี้', ephemeral: true });
          if (PAID.includes(order.status)) return i.reply({ content: 'ออเดอร์นี้ชำระเงินแล้ว ✅', ephemeral: true });
          const product = PRODUCTS.find((p) => p.id === order.productId);
          const amount = product?.price ?? 0;

          let attachment;
          let qrFileName = 'promptpay-qr.png';
          const qrFile = findQrFile();
          if (!qrFile && PROMPTPAY_ID?.trim()) {
            const payload = generatePayload(PROMPTPAY_ID.trim(), { amount });
            const buf = await QRCode.toBuffer(payload, { width: 400, margin: 2 });
            attachment = new AttachmentBuilder(buf, { name: qrFileName });
          } else if (qrFile) {
            qrFileName = `promptpay-qr${path.extname(qrFile)}`;
            attachment = new AttachmentBuilder(qrFile, { name: qrFileName });
          } else {
            return i.reply({
              content: '⚠️ ร้านยังไม่ได้ตั้งค่า `PROMPTPAY_ID` ใน `.env` (หรือวางไฟล์ `qr.png` / `qr.jpg`)',
              ephemeral: true,
            });
          }

          const qrEmbed = new EmbedBuilder()
            .setTitle('💳 สแกน QR พร้อมเพย์เพื่อชำระเงิน')
            .setColor(0x5865f2)
            .setDescription(
              [
                `**สินค้า:** ${product?.label ?? order.productId}`,
                `**ยอดที่ต้องชำระ:** ${amount} บาท`,
                PROMPTPAY_NAME?.trim() ? `**ชื่อบัญชี:** ${PROMPTPAY_NAME.trim()}` : null,
                '',
                'โอนเสร็จแล้วส่ง **รูปสลิป** ลงในห้องนี้ได้เลยครับ',
              ].filter(Boolean).join('\n'),
            )
            .setImage(`attachment://${qrFileName}`);

          return i.reply({ embeds: [qrEmbed], files: [attachment], ephemeral: true });
        }

        case 'ticket': {
          await i.deferReply({ ephemeral: true });
          const n = loadCounter() + 1;
          const embed = new EmbedBuilder()
            .setTitle('🎫 ติดต่อแอดมิน')
            .setDescription(`${i.user} พิมพ์สิ่งที่ต้องการสอบถามได้เลย ทีมงานจะตอบกลับโดยเร็ว`)
            .addFields({ name: 'ห้องที่', value: `${n}`, inline: true })
            .setColor(0x5865f2)
            .setTimestamp();
          const r = await createTicket(i, 'admin', embed, false, `ติดต่อแอดมิน-${n}`);
          if (r.existing) return i.editReply(`คุณมีห้องติดต่อแอดมินที่เปิดอยู่แล้ว: ${r.existing}`);
          saveCounter(n);
          return i.editReply(`สร้างห้องให้แล้ว: ${r.channel} ✅`);
        }

        case 'slip_confirm': {
          const order = findOrderByChannel(i.channel.id);
          if (!order) return i.reply({ content: 'ไม่พบออเดอร์ของห้องนี้', ephemeral: true });
          if (i.user.id !== order.userId) return i.reply({ content: 'เฉพาะเจ้าของออเดอร์เท่านั้น', ephemeral: true });
          if (PAID.includes(order.status)) return i.reply({ content: 'ออเดอร์นี้ชำระแล้ว', ephemeral: true });
          if (!order.slipUrl) return i.reply({ content: 'ยังไม่พบรูปสลิป ส่งรูปในห้องก่อน', ephemeral: true });
          const product = PRODUCTS.find((p) => p.id === order.productId);
          await i.deferUpdate();
          await i.message.edit({ components: [] });

          const local = await verifySlipLocal(order.slipUrl);
          if (local.ok) {
            const dupOrder = loadOrders().find((o) => o.slipRef === local.transRef && o.id !== order.id && o.status !== 'cancelled');
            if (dupOrder) {
              if (!updateOrderUnlessPaid(order.id, { status: 'review' })) return;
              await logSlip(
                order, product,
                `⚠️ สลิปนี้เคยถูกใช้แล้วในออเดอร์ #${dupOrder.id} (ตรวจจาก MiniQR: ${local.bankName} | Ref: ${local.transRef}) รอทีมงานตรวจ`,
                0xed4245,
              );
              return i.channel.send(
                `⚠️ สลิปนี้เคยถูกใช้แล้ว\n🔎 ส่งสลิปให้ทีมงานตรวจแล้ว ${STAFF_ROLE_ID ? `<@&${STAFF_ROLE_ID}>` : ''}`,
              );
            }
          } else if (local.reason === 'promptpay_qr' || local.reason === 'not_bank_slip' || local.reason === 'bad_crc') {
            if (!updateOrderUnlessPaid(order.id, { status: 'review' })) return;
            await logSlip(order, product, `⚠️ ${local.message} รอทีมงานตรวจ`, 0xed4245);
            return i.channel.send(
              `⚠️ ${local.message}\n🔎 ส่งสลิปให้ทีมงานตรวจแล้ว ${STAFF_ROLE_ID ? `<@&${STAFF_ROLE_ID}>` : ''}`,
            );
          }

          // อ่านยอดเงินและชื่อผู้รับเบื้องต้นด้วย OCR (tesseract.js ฟรีในบอท — ห้ามส่ง Auto เสมอ)
          const ocr = local.imageBuffer ? await ocrVerifySlip(local.imageBuffer, product.price) : { ok: false, reason: 'no_buffer' };
          const ocrLines = [];
          const ocrMismatch = [];
          if (ocr.ok) {
            if (ocr.amountOk === true) {
              ocrLines.push(`💰 ยอดเงินตรง: **${product.price} บาท** (อ่านจากภาพสลิป)`);
            } else if (ocr.amountOk === false) {
              const seen = ocr.detectedAmounts.map((n) => n.toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 2 })).join(', ');
              ocrMismatch.push(`ยอดเงินไม่ตรง (อ่านได้: ${seen} บาท / ต้องชำระ: ${product.price} บาท)`);
              ocrLines.push(`❌ ยอดเงินไม่ตรง (อ่านได้: ${seen} บาท / ต้องชำระ: ${product.price} บาท)`);
            } else {
              ocrLines.push(`⚠️ อ่านยอดเงินจากภาพไม่ชัดเจน (ต้องชำระ: ${product.price} บาท)`);
            }
            if (ocr.receiverOk === true) {
              ocrLines.push(`👤 ชื่อผู้รับตรง: พบคำว่า \`${ocr.matchedReceiver}\``);
            } else if (ocr.receiverOk === false) {
              ocrMismatch.push('ไม่พบชื่อผู้รับที่ตรงกับร้านบนสลิป');
              ocrLines.push('❌ ไม่พบชื่อผู้รับที่ตรงกับร้านบนสลิป');
            }
          } else if (ocr.reason !== 'unavailable') {
            ocrLines.push(`⚠️ อ่าน OCR ไม่สำเร็จ (${ocr.message || ocr.reason})`);
          }

          const ocrText = ocrLines.length ? `\n${ocrLines.join('\n')}` : '';

          // พบจุดไม่ตรงจาก OCR (ยอดเงินหรือชื่อผู้รับไม่ตรง) -> ยังไม่ล็อก slipRef เผื่อ OCR อ่านเพี้ยน แล้วเตือนสีแดงให้แอดมินตรวจ
          if (ocrMismatch.length > 0) {
            if (!updateOrderUnlessPaid(order.id, { status: 'review' })) return;
            const qrNote = local.ok ? ` (MiniQR: ${local.bankName} | Ref: ${local.transRef})` : ` (${local.message})`;
            await logSlip(
              order, product,
              `⚠️ ตรวจสลิปเบื้องต้นพบจุดไม่ตรง${qrNote}${ocrText}\n🔎 รอแอดมินตรวจสอบยอดเงินเข้าจริง`,
              0xed4245,
            );
            return i.channel.send(
              `⚠️ ตรวจสลิปเบื้องต้นพบข้อควรระวัง: ${ocrMismatch.join(' • ')}\n🔎 ส่งให้แอดมินตรวจสอบแล้ว ${STAFF_ROLE_ID ? `<@&${STAFF_ROLE_ID}>` : ''}`,
            );
          }

          // โหมดตรวจเองฟรี 100%: MiniQR ผ่าน + ไม่พบจุดไม่ตรงจาก OCR -> บันทึก ref กันซ้ำ และส่งให้แอดมินเช็กยอดเงินเข้าจริงเสมอ
          if (local.ok) {
            updateOrder(order.id, { slipRef: local.transRef });
            if (!updateOrderUnlessPaid(order.id, { status: 'review' })) return;
            const fullOcrPass = ocr.ok && ocr.amountOk === true && (ocr.receiverOk === true || ocr.receiverOk === null);
            await logSlip(
              order, product,
              `✅ ตรวจ MiniQR สลิปผ่าน (${local.bankName} | Ref: ${local.transRef} | ไม่ซ้ำในระบบ)${ocrText}\n🔎 รอแอดมินเช็กยอดเงินเข้าบัญชีจริง ${product.price} บาท แล้วกดยืนยัน`,
              fullOcrPass ? 0x57f287 : 0xfee75c,
            );
            return i.channel.send(
              fullOcrPass
                ? `✅ ตรวจสลิปเบื้องต้นผ่านแล้ว (${local.bankName} • ยอด ${product.price} บาท • ไม่ซ้ำในระบบ) รอแอดมินเช็กยอดเงินเข้าและกดยืนยัน ${STAFF_ROLE_ID ? `<@&${STAFF_ROLE_ID}>` : ''}`
                : `✅ ตรวจสลิปเบื้องต้นผ่านแล้ว (${local.bankName} • ไม่ซ้ำในระบบ) รอแอดมินเช็กยอดเงินเข้าและกดยืนยัน ${STAFF_ROLE_ID ? `<@&${STAFF_ROLE_ID}>` : ''}`,
            );
          }

          if (!updateOrderUnlessPaid(order.id, { status: 'review' })) return; // แอดมินยืนยันไปแล้ว
          await logSlip(order, product, `⚠️ ${local.message}${ocrText}\n🔎 รอทีมงานตรวจ`, 0xfee75c);
          return i.channel.send(
            `⚠️ ${local.message}\n🔎 ส่งสลิปให้ทีมงานตรวจแล้ว ${STAFF_ROLE_ID ? `<@&${STAFF_ROLE_ID}>` : ''}`,
          );
        }

        case 'paid': {
          if (!isStaff(i.member)) return i.reply({ content: 'เฉพาะทีมงานเท่านั้น', ephemeral: true });
          const order = findOrderByChannel(i.channel.id);
          if (!order) return i.reply({ content: 'ไม่พบออเดอร์ของห้องนี้', ephemeral: true });
          if (PAID.includes(order.status)) return i.reply({ content: 'ยืนยันไปแล้ว', ephemeral: true });
          await i.deferUpdate();
          await completePayment(i.channel, order, `ยืนยันโดย ${i.user.username}`, i.user.id, false);
          return i.followUp({
            content: 'เลือกสินค้าที่จะส่งให้ลูกค้า 👇 (เห็นเฉพาะคุณ)',
            components: [productMenuRow(order)],
            ephemeral: true,
          });
        }

        case 'send_menu': {
          if (!isStaff(i.member)) return i.reply({ content: 'เฉพาะทีมงานเท่านั้น', ephemeral: true });
          const order = findOrderByChannel(i.channel.id);
          if (!canDeliver(order)) return i.reply({ content: 'ออเดอร์นี้ยังไม่ได้ยืนยันชำระเงิน', ephemeral: true });
          return i.reply({
            content: 'เลือกสินค้าที่จะส่งให้ลูกค้า 👇 (เห็นเฉพาะคุณ)',
            components: [productMenuRow(order)],
            ephemeral: true,
          });
        }

        case 'key': {
          if (!isStaff(i.member)) return i.reply({ content: 'เฉพาะทีมงานเท่านั้น', ephemeral: true });
          const order = findOrderByChannel(i.channel.id);
          if (!canDeliver(order)) return i.reply({ content: 'ออเดอร์นี้ยังไม่ได้ยืนยันชำระเงิน', ephemeral: true });
          healPaid(order);
          if (order.status !== 'done') {
            const popped = popKey(order.productId);
            if (popped.key) {
              await i.deferReply({ ephemeral: true });
              await sendKeyToChannel(i.channel, order, popped.key, `${i.user.username} (จากสต็อก)`, i.user.id);
              await notifyStockLevel(order.productId, popped.remaining);
              await refreshAdminPanel().catch(console.error);
              return i.editReply(`✅ ส่งคีย์จากสต็อกให้ลูกค้าแล้ว (เหลือ \`${popped.remaining}\` คีย์)`);
            }
          }
          const modal = new ModalBuilder()
            .setCustomId('key_modal')
            .setTitle(order.status === 'done' ? 'ส่งคีย์เพิ่ม (ออเดอร์นี้ส่งแล้ว)' : 'ส่งคีย์ (สต็อกหมด - กรอกเอง)')
            .addComponents(
              new ActionRowBuilder().addComponents(
                new TextInputBuilder().setCustomId('key').setLabel('คีย์')
                  .setStyle(TextInputStyle.Paragraph).setMaxLength(1000).setRequired(true),
              ),
            );
          return i.showModal(modal);
        }

        case 'sales_today': {
          if (!isStaff(i.member)) return i.reply({ content: 'เฉพาะทีมงานเท่านั้น', ephemeral: true });
          return i.reply({ embeds: [buildSalesEmbed('day', bkkDayKey())], ephemeral: true });
        }

        case 'sales_yesterday': {
          if (!isStaff(i.member)) return i.reply({ content: 'เฉพาะทีมงานเท่านั้น', ephemeral: true });
          const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
          return i.reply({ embeds: [buildSalesEmbed('day', bkkDayKey(yesterday))], ephemeral: true });
        }

        case 'sales_pick_day': {
          if (!isStaff(i.member)) return i.reply({ content: 'เฉพาะทีมงานเท่านั้น', ephemeral: true });
          const modal = new ModalBuilder().setCustomId('sales_day_modal').setTitle('ดูยอดขายรายวัน').addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId('date')
                .setLabel('วันที่ (เช่น 2026-12-06 หรือ 06/12/2026)')
                .setPlaceholder(bkkDayKey())
                .setStyle(TextInputStyle.Short)
                .setMaxLength(20)
                .setRequired(false),
            ),
          );
          return i.showModal(modal);
        }

        case 'sales_pick_month': {
          if (!isStaff(i.member)) return i.reply({ content: 'เฉพาะทีมงานเท่านั้น', ephemeral: true });
          const modal = new ModalBuilder().setCustomId('sales_month_modal').setTitle('ดูยอดขายรายเดือน').addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId('month')
                .setLabel('เดือน (เช่น 2026-12 หรือ 12/2026)')
                .setPlaceholder(bkkMonthKey())
                .setStyle(TextInputStyle.Short)
                .setMaxLength(20)
                .setRequired(false),
            ),
          );
          return i.showModal(modal);
        }

        case 'toggle_auto': {
          if (!isStaff(i.member)) return i.reply({ content: 'เฉพาะทีมงานเท่านั้น', ephemeral: true });
          return i.reply({
            content: 'โหมด Auto ถูกยกเลิกแล้ว (ใช้ระบบแอดมินตรวจยอดและกดยืนยันปกติ)',
            ephemeral: true,
          });
        }

        case 'admin_add_stock': {
          if (!isStaff(i.member)) return i.reply({ content: 'เฉพาะทีมงานเท่านั้น', ephemeral: true });
          const keys = loadKeys();
          const menu = new StringSelectMenuBuilder()
            .setCustomId('stock_add_select')
            .setPlaceholder('เลือกสินค้าที่ต้องการเติมคีย์')
            .addOptions(PRODUCTS.slice(0, 25).map((p) => {
              const count = Array.isArray(keys[p.id]) ? keys[p.id].length : 0;
              return {
                label: p.label,
                value: p.id,
                description: `คงเหลือ ${count} คีย์`,
              };
            }));
          return i.reply({
            content: 'เลือกสินค้าที่ต้องการเติมคีย์ 👇 (เห็นเฉพาะคุณ)',
            components: [new ActionRowBuilder().addComponents(menu)],
            ephemeral: true,
          });
        }

        case 'admin_refresh_panel': {
          if (!isStaff(i.member)) return i.reply({ content: 'เฉพาะทีมงานเท่านั้น', ephemeral: true });
          return i.update({ embeds: [buildAdminPanel()], components: [adminControlRow()] });
        }

        case 'redownload_open': {
          const isAdmin = hasAllRedownloadAccess(i.member);
          const allowedIds = isAdmin ? getAllRedownloadProductIds() : getOwnedProductIds(i.user.id, i.member);
          if (!isAdmin && allowedIds.length === 0) {
            return i.reply({
              content: '❌ ไม่พบประวัติการสั่งซื้อหรือยศสินค้าสำหรับบัญชีของคุณ\nหากคุณเคยซื้อแล้วแต่ไม่พบรายการ กรุณากดปุ่ม **Ticket** เพื่อให้ทีมงานตรวจสอบครับ',
              ephemeral: true,
            });
          }
          if (allowedIds.length === 0) {
            return i.reply({ content: '⚠️ ยังไม่มีรายการสินค้าในระบบ', ephemeral: true });
          }
          if (!isAdmin && allowedIds.length === 1) {
            const res = buildRedownloadReply(i.guild, allowedIds[0]);
            await i.reply(res.payload);
            if (res.ok) await sendLog(`🔄 <@${i.user.id}> กดรับไฟล์ใหม่: **${res.label}**`).catch(console.error);
            return;
          }
          const menu = new StringSelectMenuBuilder()
            .setCustomId('redownload_select')
            .setPlaceholder(isAdmin ? 'เลือกสินค้าที่ต้องการรับไฟล์/ลิงก์ (สิทธิ์ Admin)' : 'เลือกสินค้าที่คุณซื้อไปแล้ว')
            .addOptions(allowedIds.slice(0, 25).map((id) => {
              const p = PRODUCTS.find((x) => x.id === id);
              return {
                label: (p?.label ?? id).slice(0, 100),
                value: id,
                description: 'กดเพื่อรับลิงก์/ไฟล์สินค้านี้ (เห็นเฉพาะคุณ)',
              };
            }));
          return i.reply({
            content: isAdmin
              ? `👑 **สิทธิ์ Admin** — เลือกสินค้าที่ต้องการรับไฟล์/ลิงก์ได้ทุกรายการ (**${allowedIds.length}** รายการ) 👇 (เห็นเฉพาะคุณ)`
              : `พบสินค้าที่คุณซื้อแล้วทั้งหมด **${allowedIds.length}** รายการ เลือกรายการที่ต้องการรับไฟล์ใหม่ 👇 (เห็นเฉพาะคุณ)`,
            components: [new ActionRowBuilder().addComponents(menu)],
            ephemeral: true,
          });
        }

        case 'close': {
          const ownerId = i.channel.topic?.split(':')[2];
          if (i.user.id !== ownerId && !isStaff(i.member)) {
            return i.reply({ content: 'คุณไม่มีสิทธิ์ปิดห้องนี้', ephemeral: true });
          }
          if (closingChannels.has(i.channel.id)) {
            return i.reply({ content: 'กำลังบันทึกประวัติและปิดห้องอยู่ครับ...', ephemeral: true });
          }
          closingChannels.add(i.channel.id);
          await i.reply('🔒 กำลังบันทึกประวัติแชท และจะลบห้องใน 5 วินาที...');
          await saveChannelTranscript(i.channel, i.user).catch((err) => console.error('transcript error:', err));
          return setTimeout(
            () => i.channel.delete().catch(console.error).finally(() => closingChannels.delete(i.channel.id)),
            5000,
          );
        }
      }
    }

    // ส่งฟอร์มดูยอดรายวัน / รายเดือน
    if (i.isModalSubmit() && i.customId === 'sales_day_modal') {
      if (!isStaff(i.member)) return i.reply({ content: 'เฉพาะทีมงานเท่านั้น', ephemeral: true });
      const dayKey = parseDayInput(i.fields.getTextInputValue('date'));
      if (!dayKey) return i.reply({ content: '⚠️ รูปแบบวันที่ไม่ถูกต้อง (ตัวอย่าง: `2026-12-06` หรือ `06/12/2026`)', ephemeral: true });
      return i.reply({ embeds: [buildSalesEmbed('day', dayKey)], ephemeral: true });
    }

    if (i.isModalSubmit() && i.customId === 'sales_month_modal') {
      if (!isStaff(i.member)) return i.reply({ content: 'เฉพาะทีมงานเท่านั้น', ephemeral: true });
      const monthKey = parseMonthInput(i.fields.getTextInputValue('month'));
      if (!monthKey) return i.reply({ content: '⚠️ รูปแบบเดือนไม่ถูกต้อง (ตัวอย่าง: `2026-12` หรือ `12/2026`)', ephemeral: true });
      return i.reply({ embeds: [buildSalesEmbed('month', monthKey)], ephemeral: true });
    }

    // ส่งฟอร์มเพิ่มสต็อกคีย์
    if (i.isModalSubmit() && i.customId.startsWith('stock_add_modal:')) {
      if (!isStaff(i.member)) return i.reply({ content: 'เฉพาะทีมงานเท่านั้น', ephemeral: true });
      const productId = i.customId.slice('stock_add_modal:'.length);
      const product = PRODUCTS.find((p) => p.id === productId);
      const label = product?.label ?? productId;
      const { added, skipped, total } = addKeys(productId, i.fields.getTextInputValue('keys'));
      await refreshAdminPanel().catch(console.error);
      await sendLog(`📦 ${i.user.username} เติมคีย์ให้ ${label} (+${added} คีย์, คงเหลือ ${total})`);
      return i.reply({
        content: `✅ เพิ่มคีย์ให้ **${label}** แล้ว: เพิ่ม \`${added}\` คีย์${skipped ? ` (ข้ามที่ซ้ำ \`${skipped}\`)` : ''} • คงเหลือทั้งหมด \`${total}\` คีย์`,
        embeds: [buildStockEmbed()],
        ephemeral: true,
      });
    }

    // ส่งฟอร์มคีย์ -> ส่งให้ลูกค้าในห้อง (ไม่เก็บตัวคีย์ไว้ในไฟล์)
    if (i.isModalSubmit() && i.customId === 'key_modal') {
      if (!isStaff(i.member)) return i.reply({ content: 'เฉพาะทีมงานเท่านั้น', ephemeral: true });
      const order = findOrderByChannel(i.channel.id);
      if (!order) return i.reply({ content: 'ไม่พบออเดอร์ของห้องนี้', ephemeral: true });
      healPaid(order);
      await sendKeyToChannel(i.channel, order, i.fields.getTextInputValue('key'), i.user.username, i.user.id);
      return i.reply({ content: 'ส่งคีย์ให้ลูกค้าแล้ว ✅', ephemeral: true });
    }

    // ส่งฟอร์มแจ้งปัญหา -> สร้างห้อง
    if (i.isModalSubmit() && i.customId === 'report_modal') {
      await i.deferReply({ ephemeral: true });
      const orderId = i.fields.getTextInputValue('order').trim();
      const embed = new EmbedBuilder()
        .setTitle('🛟 แจ้งปัญหา')
        .setColor(0xed4245)
        .addFields(
          { name: 'ผู้แจ้ง', value: `${i.user}`, inline: true },
          { name: 'เลขออเดอร์', value: orderId || '-', inline: true },
          { name: 'หัวข้อ', value: i.fields.getTextInputValue('subject') },
          { name: 'รายละเอียด', value: i.fields.getTextInputValue('detail') },
        )
        .setTimestamp();
      const r = await createTicket(i, 'support', embed, false);
      return i.editReply(r.existing ? `คุณมีห้องที่เปิดอยู่แล้ว: ${r.existing}` : `รับเรื่องแล้ว: ${r.channel} ✅`);
    }

    // แอดมินเลือกสินค้าจากปุ่มเติมคีย์ -> เปิดฟอร์มวางคีย์
    if (i.isStringSelectMenu() && i.customId === 'stock_add_select') {
      if (!isStaff(i.member)) return i.reply({ content: 'เฉพาะทีมงานเท่านั้น', ephemeral: true });
      const productId = i.values[0];
      const product = PRODUCTS.find((p) => p.id === productId);
      const label = product?.label ?? productId;
      return i.showModal(buildStockAddModal(productId, label));
    }

    // แอดมินเลือกสินค้าที่จะส่ง -> บอทส่งไฟล์/ลิงก์ให้ลูกค้า (เฉพาะทีมงาน)
    if (i.isStringSelectMenu() && i.customId === 'deliver_select') {
      if (!isStaff(i.member)) return i.reply({ content: 'เฉพาะทีมงานเท่านั้น', ephemeral: true });
      const order = findOrderByChannel(i.channel.id);
      if (!canDeliver(order)) {
        return i.update({ content: 'ออเดอร์นี้ยังไม่ได้ยืนยันชำระเงิน', components: [] });
      }
      healPaid(order);
      const product = PRODUCTS.find((p) => p.id === i.values[0]);
      await i.deferUpdate();
      const r = await deliverProduct(i.channel, order.userId, product);
      if (!r.ok) return i.editReply({ content: `⚠️ ${r.reason}`, components: [productMenuRow(order)] });
      const deliveredProducts = [...new Set([...(Array.isArray(order.deliveredProducts) ? order.deliveredProducts : []), product.id])];
      updateOrder(order.id, {
        ...(order.status === 'paid' ? {
          status: 'delivered',
          deliveredAt: order.deliveredAt ?? new Date().toISOString(),
          price: order.price ?? (PRODUCTS.find((p) => p.id === order.productId)?.price ?? product.price),
        } : {}),
        deliveredProducts,
      });
      order.deliveredProducts = deliveredProducts;
      await sendLog(`📦 ${i.user.username} ส่ง ${product.label} ให้ <@${order.userId}> (ออเดอร์ #${order.id})`);
      const diff = product.id !== order.productId ? '\n(ต่างจากสินค้าที่ลูกค้าสั่ง)' : '';
      const roleOk = await giveRoles(i.guild, order.userId, product);
      const roleMsg = roleOk === true ? '\nให้ยศลูกค้าแล้ว ✅'
        : roleOk === false ? '\n⚠️ ให้ยศไม่สำเร็จ เช็คว่ายศของบอทอยู่สูงกว่ายศลูกค้า และมีสิทธิ์ Manage Roles'
          : '';
      if (roleOk !== null) await sendLog(`🏷️ ให้ยศ <@${order.userId}> ${roleOk ? 'สำเร็จ' : 'ไม่สำเร็จ'} (ออเดอร์ #${order.id})`);
      return i.editReply({
        content: `ส่ง **${product.label}** ให้ลูกค้าแล้ว ✅${diff}${roleMsg}\nเลือกส่งอันอื่นเพิ่มได้`,
        components: [productMenuRow(order)],
      });
    }

    // ลูกค้าเลือกสินค้าที่จะรับไฟล์ใหม่ -> ตรวจสิทธิ์ซ้ำฝั่งเซิร์ฟเวอร์ก่อนส่งแบบ ephemeral เท่านั้น
    if (i.isStringSelectMenu() && i.customId === 'redownload_select') {
      const selectedId = i.values[0];
      const isAdmin = hasAllRedownloadAccess(i.member);
      const allowedIds = isAdmin ? getAllRedownloadProductIds() : getOwnedProductIds(i.user.id, i.member);
      if (!allowedIds.includes(selectedId)) {
        return i.reply({
          content: '❌ คุณไม่มีสิทธิ์รับไฟล์สินค้านี้ (ไม่พบประวัติการซื้อที่ยืนยันแล้วของคุณ)',
          ephemeral: true,
        });
      }
      const res = buildRedownloadReply(i.guild, selectedId);
      await i.reply(res.payload);
      if (res.ok) await sendLog(`🔄 <@${i.user.id}>${isAdmin ? ' (Admin)' : ''} กดรับไฟล์ใหม่: **${res.label}**`).catch(console.error);
      return;
    }

    // เลือกสินค้า -> สร้างห้องออเดอร์
    if (i.isStringSelectMenu() && i.customId === 'select_product') {
      const product = PRODUCTS.find((p) => p.id === i.values[0]);
      const embed = new EmbedBuilder()
        .setTitle(' รายการสั่งซื้อ')
        .setColor(0x5865f2)
        .addFields(
          { name: 'ลูกค้า', value: `${i.user}`, inline: true },
          { name: 'สินค้า', value: product.label, inline: true },
          { name: 'ราคา', value: `${product.price} บาท`, inline: true },
        )
        .setTimestamp();

      const r = await createTicket(i, 'order', embed, true);
      if (r.existing) return i.update({ content: `คุณมีห้องออเดอร์ที่เปิดอยู่แล้ว: ${r.existing}`, components: [] });

      const orders = loadOrders();
      orders.push({
        id: Date.now().toString(36), userId: i.user.id, productId: product.id, price: product.price,
        channelId: r.channel.id, messageId: r.message.id, status: 'pending', awaitingSlip: false, createdAt: new Date().toISOString(),
      });
      saveOrders(orders);
      return i.update({ content: `สร้างห้องให้แล้ว: ${r.channel} ✅`, components: [] });
    }
  } catch (err) {
    console.error(err);
    if (i.isRepliable() && !i.replied && !i.deferred) {
      i.reply({ content: 'เกิดข้อผิดพลาด', ephemeral: true }).catch(() => { });
    }
  }
});

process.on('unhandledRejection', (e) => console.error('unhandledRejection:', e));
process.on('uncaughtException', (e) => console.error('uncaughtException:', e));
client.on('error', (e) => console.error('client error:', e));
console.log('กำลังล็อกอิน...');
client.login(TOKEN)
  .then(() => console.log('login ok'))
  .catch((e) => console.error('LOGIN FAILED:', e.message));
