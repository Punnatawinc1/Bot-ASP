// npm i discord.js@latest dotenv   (ต้อง discord.js >= 14.19 สำหรับ Components V2)
// .env:
//   TOKEN=, GUILD_ID=
//   PANEL_CHANNEL_ID=  (ห้องที่ให้บอทโพสต์/อัปเดตแผงเมนูอัตโนมัติ)
//   CATEGORY_ID=       (ไม่บังคับ: หมวดที่สร้างห้องออเดอร์)
//   STAFF_ROLE_ID=     (ไม่บังคับ: ยศทีมงาน)
//   SLIPOK_API_KEY=, SLIPOK_BRANCH_ID=  (ไม่บังคับ: ตรวจสลิปอัตโนมัติด้วย SlipOK)
//   LOG_CHANNEL_ID=    (ไม่บังคับ: ห้อง log ของทีมงาน บันทึกว่าใครยืนยัน/ส่งคีย์)
//   SALES_CHANNEL_ID=  (ห้องสรุปยอดขายอัตโนมัติทุกเที่ยงคืน)
//   ADMIN_CONTROL_CHANNEL_ID= (ห้องแผงควบคุมแอดมิน ปุ่มเปิด-ปิดโหมด Auto)
//   RECEIVER_MATCH=    (ไม่บังคับ: ข้อความที่ต้องเจอในข้อมูลผู้รับ เช่น เลขบัญชี 4 ตัวท้าย)
//   วางไฟล์ logo.png ไว้โฟลเดอร์เดียวกับ index.js (โลโก้ร้านบนแผงเมนู)
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const generatePayload = require('promptpay-qr');
const QRCode = require('qrcode');
const {
  Client, GatewayIntentBits, ActionRowBuilder, ButtonBuilder, ButtonStyle,
  StringSelectMenuBuilder, EmbedBuilder, ChannelType, PermissionFlagsBits,
  PermissionsBitField, MessageFlags, ContainerBuilder, TextDisplayBuilder,
  SeparatorBuilder, SeparatorSpacingSize, MediaGalleryBuilder, MediaGalleryItemBuilder,
  ModalBuilder, TextInputBuilder, TextInputStyle, AttachmentBuilder,
} = require('discord.js');

const { TOKEN, GUILD_ID, PANEL_CHANNEL_ID, CATEGORY_ID, STAFF_ROLE_ID,
  SLIPOK_API_KEY, SLIPOK_BRANCH_ID, RECEIVER_MATCH, PROMPTPAY_ID, PROMPTPAY_NAME, LOG_CHANNEL_ID, CUSTOMER_ROLE_ID } = process.env;
// ห้องที่รวมวิธีใช้งานเบื้องต้นและวิธีแก้ปัญหา (บอทแนบลิงก์ห้องนี้ให้ลูกค้าตอนส่งคีย์) เปลี่ยนได้ด้วยตัวแปร GUIDE_CHANNEL_ID
const GUIDE_CHANNEL_ID = process.env.GUIDE_CHANNEL_ID || '1566775273188237482';
const SALES_CHANNEL_ID = process.env.SALES_CHANNEL_ID || '1580415812148142080';
const ADMIN_CONTROL_CHANNEL_ID = process.env.ADMIN_CONTROL_CHANNEL_ID || '1580469943487430666';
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
// true = ตรวจสลิปผ่านแล้วต้องรอแอดมินกดยืนยันก่อน บอทถึงจะส่งสินค้า
const ADMIN_CONFIRM = true;
// true = ลูกค้าต้องกดปุ่ม "ส่งสลิป" ก่อน บอทถึงจะตอบรูปที่ส่ง (กันบอทตอบรูปอื่นที่ไม่ใช่สลิป)
const REQUIRE_SLIP_BUTTON = false;
// ใส่ delivery ในสินค้าแต่ละชิ้น เพื่อให้บอทส่งไฟล์/ลิงก์ของสินค้านั้นตอนแอดมินกดยืนยัน
//   delivery: { type: 'file', path: 'files/ชื่อไฟล์.zip' }  = แนบไฟล์ zip (วางไฟล์ในโฟลเดอร์ files)
//   delivery: { type: 'link', url: 'https://drive.google.com/...' } = ส่งลิงก์ Drive
//   ไม่ใส่ หรือ { type: 'none' } = แอดมินส่งสินค้าเอง
// ตัวอย่าง: { id: 'Fishing Orca', label: 'Fishing Orca', price: 239, delivery: { type: 'file', path: 'files/orca.zip' } },
const PRODUCTS = [
  { id: 'Fishing Orca', label: 'Fishing Orca', price: 239 },
  { id: 'Fishing Social', label: 'Fishing Social', price: 239 },
  { id: 'Fishing Wavevy', label: 'Fishing Wavevy', price: 239 },
  { id: 'Fishing Los Leopard', label: 'Fishing Los Leopard', price: 239 },
  { id: 'Fishing Hope Commu', label: 'Fishing Hope Commu', price: 239 },
  { id: 'Fishing Bit town', label: 'Fishing Bit town', price: 239 },
  { id: 'Fishing Last city', label: 'Fishing Last city', price: 259 },
  { id: 'Fishing Test Town', label: 'Fishing Test Town', price: 239 },
];

// ลิงก์/ไฟล์สินค้าเก็บแยกในไฟล์ delivery.json (ไม่ขึ้น GitHub) เพื่อไม่ให้ลิงก์หลุดจาก repo สาธารณะ
// รูปแบบ: { "ชื่อ id สินค้า": { "type": "link", "url": "..." } หรือ { "type": "file", "path": "files/xxx.zip" } }
let DELIVERY = {};
try {
  const deliveryPath = [dataPath('delivery.json'), path.join(__dirname, 'delivery.json')].find((p) => fs.existsSync(p));
  if (deliveryPath) {
    DELIVERY = JSON.parse(fs.readFileSync(deliveryPath, 'utf8'));
  } else if (process.env.DELIVERY_JSON?.trim()) {
    DELIVERY = JSON.parse(process.env.DELIVERY_JSON);
  }
} catch (err) {
  console.warn('ไม่พบหรืออ่าน delivery.json ไม่ได้ สินค้าจะต้องส่งเอง:', err.message);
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

// ====== สถานะเปิด-ปิดร้าน และสต็อกคีย์อัตโนมัติ ======
const KEYS_DB = dataPath('keys.json');
const LOW_STOCK_THRESHOLD = 3;
const isAutoMode = () => loadMeta().autoMode === true;
const isShopOpen = () => loadMeta().shopOpen !== false;
const getShopCloseReason = () => loadMeta().shopCloseReason || 'ร้านปิดให้บริการชั่วคราว กรุณารอเปิดร้านอีกครั้งครับ';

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

  const open = isShopOpen();
  const statusLine = open
    ? (isAutoMode()
      ? '🟢 **สถานะร้าน: เปิดให้บริการ** (⚡ โหมด Auto — ส่งสินค้าและคีย์อัตโนมัติ)'
      : '🟢 **สถานะร้าน: เปิดให้บริการ**')
    : `🔴 **สถานะร้าน: ปิดชั่วคราว** — ${getShopCloseReason()}`;

  const c = new ContainerBuilder().setAccentColor(open ? 0x5865f2 : 0xed4245);
  if (HAS_LOGO) {
    c.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://logo.png')),
    );
  }
  c.addTextDisplayComponents(text(`# ${SHOP_NAME}\n${SHOP_DESC}\n${statusLine}`))
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(text('## Shop'))
    .addActionRowComponents(new ActionRowBuilder().addComponents(
      btn('buy', open ? 'Buy-ซื้อ' : 'ร้านปิดชั่วคราว', open ? ButtonStyle.Success : ButtonStyle.Secondary, open ? '🛒' : '🔒').setDisabled(!open),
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

async function refreshPanel() {
  if (!PANEL_CHANNEL_ID) return false;
  const ch = await client.channels.fetch(PANEL_CHANNEL_ID).catch(() => null);
  if (!ch) return false;
  await postPanel(ch);
  return true;
}

// ====== แผงควบคุมแอดมิน (เปิด-ปิดโหมด Auto / เปิด-ปิดร้าน) ======
function buildAdminPanel() {
  const auto = isAutoMode();
  const open = isShopOpen();
  const keys = loadKeys();
  const stockLines = PRODUCTS.map((p) => {
    const count = Array.isArray(keys[p.id]) ? keys[p.id].length : 0;
    const badge = count === 0 ? '🔴' : count <= LOW_STOCK_THRESHOLD ? '🟡' : '🟢';
    return `${badge} **${p.label}**: \`${count}\` คีย์`;
  }).join('\n');

  return new EmbedBuilder()
    .setTitle('⚙️ แผงควบคุมร้านค้า (Admin)')
    .setColor(!open ? 0xed4245 : auto ? 0x57f287 : 0x5865f2)
    .addFields(
      {
        name: '🤖 โหมด Auto',
        value: auto
          ? '🟢 **เปิดใช้งาน** (สลิปผ่าน → ส่งสินค้า + ให้ยศ + ส่งคีย์อัตโนมัติ)'
          : '⚪ **ปิดอยู่** (โหมดแอดมินปกติ — แอดมินกดยืนยันและส่งของเอง)',
      },
      {
        name: '🏪 สถานะร้าน',
        value: open
          ? '🟢 เปิดให้บริการ'
          : `🔴 ปิดชั่วคราว — ${getShopCloseReason()}`,
      },
      {
        name: '📦 สต็อกคีย์คงเหลือ',
        value: (stockLines || 'ไม่มีสินค้าในระบบ').slice(0, 1024),
      },
    )
    .setFooter({ text: 'กดปุ่มด้านล่างเพื่อสลับโหมด • เติมคีย์ด้วย /stock add' })
    .setTimestamp();
}

const adminControlRow = () => {
  const auto = isAutoMode();
  const open = isShopOpen();
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('toggle_auto')
      .setLabel(auto ? 'ปิดโหมด Auto' : 'เปิดโหมด Auto')
      .setEmoji(auto ? '🛑' : '🤖')
      .setStyle(auto ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId('toggle_shop')
      .setLabel(open ? 'ปิดร้านชั่วคราว' : 'เปิดร้าน')
      .setEmoji(open ? '🔴' : '🟢')
      .setStyle(open ? ButtonStyle.Secondary : ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId('admin_refresh_panel')
      .setLabel('รีเฟรชสถานะ')
      .setEmoji('🔄')
      .setStyle(ButtonStyle.Secondary),
  );
};

async function postAdminPanel(channel) {
  const payload = { embeds: [buildAdminPanel()], components: [adminControlRow()] };
  const msgs = await channel.messages.fetch({ limit: 20 });
  const old = msgs.find((m) => m.author.id === client.user.id && m.components?.some((r) => r.components?.some((c) => c.customId === 'toggle_auto')));
  return old ? old.edit(payload) : channel.send(payload);
}

async function refreshAdminPanel() {
  if (!ADMIN_CONTROL_CHANNEL_ID) return false;
  const ch = await client.channels.fetch(ADMIN_CONTROL_CHANNEL_ID).catch(() => null);
  if (!ch) return false;
  await postAdminPanel(ch);
  return true;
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
        name: 'shop',
        description: 'เปิด/ปิดร้านชั่วคราว หรือดูสถานะร้าน (เฉพาะทีมงาน)',
        options: [
          {
            name: 'action',
            description: 'เลือกการทำงาน',
            type: 3,
            required: true,
            choices: [
              { name: '🟢 เปิดร้าน', value: 'open' },
              { name: '🔴 ปิดร้านชั่วคราว', value: 'close' },
              { name: 'ℹ️ ดูสถานะร้าน', value: 'status' },
            ],
          },
          { name: 'reason', description: 'ข้อความแจ้งเหตุผล (ใช้ตอนปิดร้าน)', type: 3, required: false },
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

// ส่งรูปสลิปไปตรวจกับ SlipOK (ส่งยอดไปด้วย และเปิด log เพื่อกันสลิปซ้ำ)
async function verifySlip(url, amount) {
  const img = await fetch(url);
  const form = new FormData();
  form.append('files', new Blob([Buffer.from(await img.arrayBuffer())]), 'slip.png');
  form.append('amount', String(amount));
  form.append('log', 'true');
  const res = await fetch(`https://api.slipok.com/api/line/apikey/${SLIPOK_BRANCH_ID}`, {
    method: 'POST', headers: { 'x-authorization': SLIPOK_API_KEY }, body: form,
  });
  const json = await res.json().catch(() => ({}));
  console.log('SlipOK response:', JSON.stringify(json));
  return { ok: res.ok && json.success === true, json };
}

const PAID = ['paid', 'delivered', 'done'];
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

function formatTranscriptLines(messages) {
  return messages.map((m) => {
    const parts = [];
    if (m.content) parts.push(m.content);
    for (const a of m.attachments.values()) {
      parts.push(`[ไฟล์แนบ: ${a.name} (${a.url})]`);
    }
    for (const e of m.embeds) {
      const summary = [e.title, e.description].filter(Boolean).join(' | ').replace(/\s+/g, ' ').slice(0, 200);
      if (summary) parts.push(`[Embed: ${summary}]`);
    }
    return `[${bkkDateTime(m.createdAt)}] ${m.author?.tag || 'Unknown'} (${m.author?.id || '-'}): ${parts.join(' ') || '(ไม่มีข้อความ)'}`;
  });
}

async function saveChannelTranscript(channel, closedBy) {
  const messages = await fetchAllMessages(channel);
  const order = findOrderByChannel(channel.id);
  const header = [
    `=== TRANSCRIPT: #${channel.name} ===`,
    `Channel ID : ${channel.id}`,
    `Topic      : ${channel.topic || '-'}`,
    order ? `Order      : #${order.id} | ${order.productId} | ${order.status} | User: ${order.userId}` : null,
    `Closed By  : ${closedBy.tag} (${closedBy.id})`,
    `Closed At  : ${bkkDateTime()} (UTC+7)`,
    `Messages   : ${messages.length}`,
    '========================================',
    '',
  ].filter((x) => x !== null);

  const text = [...header, ...formatTranscriptLines(messages)].join('\n');
  fs.mkdirSync(TRANSCRIPT_DIR, { recursive: true });
  const safeName = channel.name.replace(/[^a-zA-Z0-9ก-๙_-]/g, '_').slice(0, 40) || 'channel';
  const fileName = `${safeName}-${bkkDayKey()}-${Date.now()}.txt`;
  const filePath = path.join(TRANSCRIPT_DIR, fileName);
  fs.writeFileSync(filePath, text, 'utf8');

  if (LOG_CHANNEL_ID) {
    const logCh = await client.channels.fetch(LOG_CHANNEL_ID).catch(() => null);
    if (logCh) {
      const embed = new EmbedBuilder()
        .setTitle('📝 บันทึกประวัติแชทก่อนปิดห้อง')
        .setColor(0x99aab5)
        .addFields(
          { name: 'ห้อง', value: `#${channel.name}`, inline: true },
          { name: 'ปิดโดย', value: `${closedBy}`, inline: true },
          { name: 'จำนวนข้อความ', value: `${messages.length}`, inline: true },
          ...(order ? [{ name: 'ออเดอร์', value: `#${order.id} (${order.productId} - ${order.status})` }] : []),
        )
        .setTimestamp();
      await logCh.send({
        embeds: [embed],
        files: [new AttachmentBuilder(filePath, { name: fileName })],
        allowedMentions: { parse: [] },
      }).catch(console.error);
    }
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
    const merged = {
      ...inc,
      ...cur,
      status: incRank > curRank ? inc.status : cur.status,
      price: cur.price ?? inc.price,
      deliveredAt: cur.deliveredAt ?? inc.deliveredAt,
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
    if ((match = content.match(/✅ ออเดอร์ #([a-z0-9]+) \(([^)]+)\) ของ <@(\d+)> ยืนยันชำระเงิน/))) {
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
      updateOrder(order.id, {
        status: 'delivered',
        deliveredAt: order.deliveredAt ?? new Date().toISOString(),
        price: order.price ?? product.price,
      });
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
    if (popped.remaining === 0) {
      await sendLog(`🚨 **คีย์หมดสต็อก!** สินค้า **${label}** เหลือ \`0\` คีย์ (เติมด้วย \`/stock add\`) ${STAFF_ROLE_ID ? `<@&${STAFF_ROLE_ID}>` : ''}`);
    } else if (popped.remaining <= LOW_STOCK_THRESHOLD) {
      await sendLog(`⚠️ **คีย์ใกล้หมด!** สินค้า **${label}** เหลือ \`${popped.remaining}\` คีย์ (เติมด้วย \`/stock add\`)`);
    }
    await refreshAdminPanel().catch(console.error);
    return { autoKeySent: true, autoDelivered, remaining: popped.remaining };
  }

  await sendLog(`🚨 **คีย์หมดสต็อก!** สินค้า **${label}** เหลือ \`0\` คีย์ (ออเดอร์ #${order.id} รอแอดมินส่งคีย์เอง) ${STAFF_ROLE_ID ? `<@&${STAFF_ROLE_ID}>` : ''}`);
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

    // /shop -> เปิด/ปิดร้านชั่วคราว (เฉพาะทีมงาน)
    if (i.isChatInputCommand() && i.commandName === 'shop') {
      if (!isStaff(i.member)) return i.reply({ content: 'เฉพาะทีมงานเท่านั้น', ephemeral: true });
      const action = i.options.getString('action');
      if (action === 'open') {
        saveMeta({ shopOpen: true, shopCloseReason: '' });
        await refreshPanel().catch(console.error);
        await refreshAdminPanel().catch(console.error);
        await sendLog(`🟢 ${i.user.username} เปิดร้านแล้ว`);
        return i.reply({ content: '🟢 **เปิดร้านแล้ว!** อัปเดตแผงหน้าร้านเรียบร้อย', embeds: [buildStockEmbed()], ephemeral: true });
      }
      if (action === 'close') {
        const reason = (i.options.getString('reason') || '').trim();
        saveMeta({ shopOpen: false, shopCloseReason: reason });
        await refreshPanel().catch(console.error);
        await refreshAdminPanel().catch(console.error);
        await sendLog(`🔴 ${i.user.username} ปิดร้านชั่วคราว${reason ? ` (${reason})` : ''}`);
        return i.reply({ content: `🔴 **ปิดร้านชั่วคราวแล้ว!**${reason ? `\nเหตุผล: ${reason}` : ''}`, ephemeral: true });
      }
      const open = isShopOpen();
      return i.reply({
        content: open ? '🟢 ขณะนี้ **ร้านเปิดให้บริการ**' : `🔴 ขณะนี้ **ร้านปิดชั่วคราว** — ${getShopCloseReason()}`,
        embeds: [buildStockEmbed()],
        ephemeral: true,
      });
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
        const modal = new ModalBuilder()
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
        return i.showModal(modal);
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
          if (!isShopOpen()) {
            return i.reply({ content: `🔴 ${getShopCloseReason()}`, ephemeral: true });
          }
          const keys = loadKeys();
          const auto = isAutoMode();
          const menu = new StringSelectMenuBuilder()
            .setCustomId('select_product')
            .setPlaceholder('เลือกสินค้า')
            .addOptions(PRODUCTS.map((p) => {
              const count = Array.isArray(keys[p.id]) ? keys[p.id].length : 0;
              return {
                label: p.label,
                value: p.id,
                description: `${p.price} บาท${auto && count > 0 ? ` • พร้อมส่งอัตโนมัติ ${count} คีย์` : ''}`,
              };
            }));
          return i.reply({
            content: 'เลือกสินค้าที่ต้องการ ',
            components: [new ActionRowBuilder().addComponents(menu)],
            ephemeral: true,
          });
        }

        case 'prices': {
          const keys = loadKeys();
          const auto = isAutoMode();
          const lines = PRODUCTS.map((p) => {
            const count = Array.isArray(keys[p.id]) ? keys[p.id].length : 0;
            return `**${p.label}** - ${p.price} บาท${auto && count > 0 ? ` *(พร้อมส่ง ${count} คีย์)*` : ''}`;
          }).join('\n');
          const embed = new EmbedBuilder().setTitle(' ราคาสินค้า').setDescription(lines).setColor(0xfee75c);
          if (!isShopOpen()) embed.setFooter({ text: `🔴 ขณะนี้ร้านปิดชั่วคราว — ${getShopCloseReason()}` });
          return i.reply({ embeds: [embed], ephemeral: true });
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

          let failReason = null;
          if (SLIPOK_API_KEY && SLIPOK_BRANCH_ID) {
            try {
              const { ok, json } = await verifySlip(order.slipUrl, product.price);
              const d = json.data ?? {};
              const dup = d.transRef && loadOrders().some((o) => o.slipRef === d.transRef && o.id !== order.id);
              const amountOk = d.amount === undefined || Number(d.amount) === product.price;
              const receiverOk = !RECEIVER_MATCH || JSON.stringify(d).includes(RECEIVER_MATCH);
              if (ok && !dup && amountOk && receiverOk) {
                if (ADMIN_CONFIRM && !isAutoMode()) {
                  updateOrder(order.id, { status: 'review', slipRef: d.transRef ?? null });
                  await logSlip(order, product, '✅ SlipOK ตรวจผ่าน (ยอดตรง ไม่ซ้ำ) รอแอดมินกดยืนยัน', 0x57f287);
                  return i.channel.send(`✅ ตรวจสลิปผ่านแล้ว รอแอดมินกดยืนยัน ${STAFF_ROLE_ID ? `<@&${STAFF_ROLE_ID}>` : ''}`);
                }
                updateOrder(order.id, { status: 'paid', slipRef: d.transRef ?? null });
                await logSlip(order, product, '✅ SlipOK ตรวจผ่าน ยืนยันและส่งสินค้าอัตโนมัติ', 0x57f287);
                return completePayment(i.channel, order, 'ตรวจสลิปอัตโนมัติ (โหมด Auto)', client.user.id, true);
              }
              failReason = dup ? 'สลิปนี้เคยถูกใช้แล้ว'
                : !amountOk ? 'ยอดเงินไม่ตรงกับราคาสินค้า'
                  : !receiverOk ? 'บัญชีผู้รับไม่ตรงกับร้าน'
                    : (json.message ?? 'ตรวจสลิปไม่ผ่าน');
            } catch (err) {
              console.error(err);
              failReason = 'ระบบตรวจสลิปขัดข้อง';
            }
          }

          // ไม่ได้เปิดตรวจอัตโนมัติ หรือตรวจไม่ผ่าน -> ส่งให้ทีมงานตรวจ
          updateOrder(order.id, { status: 'review' });
          await logSlip(
            order, product,
            failReason ? `⚠️ ${failReason} รอทีมงานตรวจ` : '🔎 ไม่ได้เปิดตรวจอัตโนมัติ รอทีมงานตรวจ',
            failReason ? 0xed4245 : 0xfee75c,
          );
          return i.channel.send(
            `${failReason ? `⚠️ ${failReason}\n` : ''}🔎 ส่งสลิปให้ทีมงานตรวจแล้ว ${STAFF_ROLE_ID ? `<@&${STAFF_ROLE_ID}>` : ''}`,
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
          if (!order || !PAID.includes(order.status)) return i.reply({ content: 'ออเดอร์นี้ยังไม่ได้ยืนยันชำระเงิน', ephemeral: true });
          return i.reply({
            content: 'เลือกสินค้าที่จะส่งให้ลูกค้า 👇 (เห็นเฉพาะคุณ)',
            components: [productMenuRow(order)],
            ephemeral: true,
          });
        }

        case 'key': {
          if (!isStaff(i.member)) return i.reply({ content: 'เฉพาะทีมงานเท่านั้น', ephemeral: true });
          const order = findOrderByChannel(i.channel.id);
          if (!order || !PAID.includes(order.status)) return i.reply({ content: 'ออเดอร์นี้ยังไม่ได้ยืนยันชำระเงิน', ephemeral: true });
          const modal = new ModalBuilder().setCustomId('key_modal').setTitle('ส่งคีย์ให้ลูกค้า').addComponents(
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
          const next = !isAutoMode();
          saveMeta({ autoMode: next });
          await i.update({ embeds: [buildAdminPanel()], components: [adminControlRow()] });
          await refreshPanel().catch(console.error);
          await sendLog(`${next ? '🤖' : '👤'} ${i.user.username} ${next ? 'เปิดโหมด Auto' : 'ปิดโหมด Auto (กลับเป็นโหมดแอดมินปกติ)'}`);
          return i.followUp({
            content: next
              ? '🤖 **เปิดโหมด Auto แล้ว!** (สลิปผ่าน → ส่งสินค้า + ให้ยศ + ส่งคีย์อัตโนมัติ)'
              : '👤 **ปิดโหมด Auto แล้ว!** (กลับเป็นระบบแอดมินปกติ — แอดมินกดยืนยันและส่งของเอง)',
            ephemeral: true,
          });
        }

        case 'toggle_shop': {
          if (!isStaff(i.member)) return i.reply({ content: 'เฉพาะทีมงานเท่านั้น', ephemeral: true });
          const next = !isShopOpen();
          saveMeta({ shopOpen: next, shopCloseReason: next ? '' : getShopCloseReason() });
          await i.update({ embeds: [buildAdminPanel()], components: [adminControlRow()] });
          await refreshPanel().catch(console.error);
          await sendLog(`${next ? '🟢' : '🔴'} ${i.user.username} ${next ? 'เปิดร้านแล้ว' : 'ปิดร้านชั่วคราว'}`);
          return i.followUp({
            content: next ? '🟢 **เปิดร้านแล้ว!**' : '🔴 **ปิดร้านชั่วคราวแล้ว!**',
            ephemeral: true,
          });
        }

        case 'admin_refresh_panel': {
          if (!isStaff(i.member)) return i.reply({ content: 'เฉพาะทีมงานเท่านั้น', ephemeral: true });
          return i.update({ embeds: [buildAdminPanel()], components: [adminControlRow()] });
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

    // แอดมินเลือกสินค้าที่จะส่ง -> บอทส่งไฟล์/ลิงก์ให้ลูกค้า (เฉพาะทีมงาน)
    if (i.isStringSelectMenu() && i.customId === 'deliver_select') {
      if (!isStaff(i.member)) return i.reply({ content: 'เฉพาะทีมงานเท่านั้น', ephemeral: true });
      const order = findOrderByChannel(i.channel.id);
      if (!order || !PAID.includes(order.status)) {
        return i.update({ content: 'ออเดอร์นี้ยังไม่ได้ยืนยันชำระเงิน', components: [] });
      }
      const product = PRODUCTS.find((p) => p.id === i.values[0]);
      await i.deferUpdate();
      const r = await deliverProduct(i.channel, order.userId, product);
      if (!r.ok) return i.editReply({ content: `⚠️ ${r.reason}`, components: [productMenuRow(order)] });
      if (order.status === 'paid') {
        updateOrder(order.id, {
          status: 'delivered',
          deliveredAt: order.deliveredAt ?? new Date().toISOString(),
          price: order.price ?? (PRODUCTS.find((p) => p.id === order.productId)?.price ?? product.price),
        });
      }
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

    // เลือกสินค้า -> สร้างห้องออเดอร์
    if (i.isStringSelectMenu() && i.customId === 'select_product') {
      if (!isShopOpen()) {
        return i.update({ content: `🔴 ${getShopCloseReason()}`, components: [] });
      }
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
