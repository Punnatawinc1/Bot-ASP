// npm i discord.js@latest dotenv   (ต้อง discord.js >= 14.19 สำหรับ Components V2)
// .env:
//   TOKEN=, GUILD_ID=
//   PANEL_CHANNEL_ID=  (ห้องที่ให้บอทโพสต์/อัปเดตแผงเมนูอัตโนมัติ)
//   CATEGORY_ID=       (ไม่บังคับ: หมวดที่สร้างห้องออเดอร์)
//   STAFF_ROLE_ID=     (ไม่บังคับ: ยศทีมงาน)
//   SLIPOK_API_KEY=, SLIPOK_BRANCH_ID=  (ไม่บังคับ: ตรวจสลิปอัตโนมัติด้วย SlipOK)
//   LOG_CHANNEL_ID=    (ไม่บังคับ: ห้อง log ของทีมงาน บันทึกว่าใครยืนยัน/ส่งคีย์)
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
const LOGO_PATH = path.join(__dirname, 'logo.png');
const HAS_LOGO = fs.existsSync(LOGO_PATH);
const findQrFile = () => ['qr.png', 'qr.jpg', 'qr.jpeg']
  .map((f) => path.join(__dirname, f))
  .find((p) => fs.existsSync(p));

// ====== ตั้งค่าร้าน แก้ตรงนี้ ======
const SHOP_NAME = 'ASP SHOP';
const SHOP_DESC = 'ร้านค้า กดปุ่มด้านล่างได้เลย ';
// true = ตรวจสลิปผ่านแล้วต้องรอแอดมินกดยืนยันก่อน บอทถึงจะส่งสินค้า
const ADMIN_CONFIRM = true;
// true = ลูกค้าต้องกดปุ่ม "ส่งสลิป" ก่อน บอทถึงจะตอบรูปที่ส่ง (กันบอทตอบรูปอื่นที่ไม่ใช่สลิป)
const REQUIRE_SLIP_BUTTON = false;
// true = ส่งสรุปยอดขายเมื่อวานเข้าห้อง log ทุกเที่ยงคืน (เวลาไทย) และสรุปเดือนก่อนในวันที่ 1 ของเดือน
const DAILY_SUMMARY = true;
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
  DELIVERY = JSON.parse(fs.readFileSync(path.join(__dirname, 'delivery.json'), 'utf8'));
} catch (err) {
  console.warn('ไม่พบหรืออ่าน delivery.json ไม่ได้ สินค้าจะต้องส่งเอง:', err.message);
}


// ====== เก็บออเดอร์ลงไฟล์ ======
const DB = path.join(__dirname, 'orders.json');
const loadOrders = () => { try { return JSON.parse(fs.readFileSync(DB, 'utf8')); } catch { return []; } };
const saveOrders = (o) => fs.writeFileSync(DB, JSON.stringify(o, null, 2));
// ====== ตัวนับเลขห้อง "ติดต่อแอดมิน" ======
const CNT = path.join(__dirname, 'counter.json');
const loadCounter = () => { try { return JSON.parse(fs.readFileSync(CNT, 'utf8')).admin || 0; } catch { return 0; } };
const saveCounter = (n) => fs.writeFileSync(CNT, JSON.stringify({ admin: n }));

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

let started = false;
async function onReady() {
  if (started) return;
  started = true;
  console.log(`Logged in as ${client.user.tag}`);
  try {
    const guild = await client.guilds.fetch(GUILD_ID);
    await guild.commands.set([{
      name: 'setup',
      description: 'ส่ง/อัปเดตแผงเมนูร้านค้าในห้องนี้',
      defaultMemberPermissions: PermissionFlagsBits.Administrator.toString(),
    }, {
      name: 'sales',
      description: 'สรุปยอดขาย (เฉพาะทีมงาน)',
      options: [{
        name: 'period',
        description: 'ช่วงเวลา',
        type: 3, // STRING
        required: true,
        choices: [
          { name: 'วันนี้', value: 'today' },
          { name: 'เมื่อวาน', value: 'yesterday' },
          { name: 'เดือนนี้', value: 'month' },
          { name: 'เดือนก่อน', value: 'lastmonth' },
        ],
      }],
    }]);
    if (PANEL_CHANNEL_ID) {
      const ch = await client.channels.fetch(PANEL_CHANNEL_ID).catch(() => null);
      if (ch) await postPanel(ch).catch(console.error);
    }
    sendLog('🟢 บอทออนไลน์');
    startDailySummary();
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
  updateOrder(o.id, {
    status: 'paid',
    paidAt: new Date().toISOString(),
    price: PRODUCTS.find((p) => p.id === o.productId)?.price,
  });
  o.status = 'paid'; // อัปเดตตัวแปรในหน่วยความจำด้วย เพื่อให้ขั้นตอนถัดไปใช้สถานะใหม่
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
    const full = path.join(__dirname, d.path);
    if (!fs.existsSync(full)) return { ok: false, reason: `ไม่พบไฟล์ ${d.path} บนเซิร์ฟเวอร์` };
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

// ยืนยันชำระเงิน -> แก้ข้อความออเดอร์ (ส่งสินค้าให้แอดมินเลือกเอง)
async function completePayment(channel, order, by) {
  updateOrder(order.id, {
    status: 'paid',
    paidAt: new Date().toISOString(),
    price: PRODUCTS.find((p) => p.id === order.productId)?.price,
  });
  const msg = await channel.messages.fetch(order.messageId).catch(() => null);
  if (msg?.embeds[0]) {
    const embed = EmbedBuilder.from(msg.embeds[0]).setColor(0x57f287).setFooter({ text: `✅ ชำระเงินแล้ว (${by})` });
    await msg.edit({ embeds: [embed], components: [staffRow()] });
  }
  await channel.send('✅ ชำระเงินเรียบร้อย รอทีมงานส่งสินค้าให้');
  const label = PRODUCTS.find((p) => p.id === order.productId)?.label ?? order.productId;
  await sendLog(`✅ ออเดอร์ #${order.id} (${label}) ของ <@${order.userId}> ยืนยันชำระเงิน (${by})`);
}

// ====== สรุปยอดขาย (นับเฉพาะออเดอร์ที่ชำระแล้ว ตามเวลาไทย) ======
const TZ = 'Asia/Bangkok';
const dayKey = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d); // YYYY-MM-DD
const monthKey = (d) => dayKey(d).slice(0, 7);

function periodFilter(period, now = new Date()) {
  const today = dayKey(now);
  const yesterday = dayKey(new Date(now.getTime() - 24 * 3600 * 1000));
  const thisMonth = today.slice(0, 7);
  const [y, m] = thisMonth.split('-').map(Number);
  const lastMonth = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  switch (period) {
    case 'yesterday': return { title: `ยอดขายเมื่อวาน (${yesterday})`, test: (d) => dayKey(d) === yesterday };
    case 'month': return { title: `ยอดขายเดือนนี้ (${thisMonth})`, test: (d) => monthKey(d) === thisMonth };
    case 'lastmonth': return { title: `ยอดขายเดือนก่อน (${lastMonth})`, test: (d) => monthKey(d) === lastMonth };
    default: return { title: `ยอดขายวันนี้ (${today})`, test: (d) => dayKey(d) === today };
  }
}

function salesReport(test) {
  const rows = loadOrders()
    .filter((o) => PAID.includes(o.status))
    .filter((o) => test(new Date(o.paidAt ?? o.createdAt))); // ออเดอร์เก่าที่ไม่มี paidAt ใช้เวลาเปิดห้องแทน
  const byProduct = {};
  let total = 0;
  for (const o of rows) {
    const p = PRODUCTS.find((x) => x.id === o.productId);
    const price = o.price ?? p?.price ?? 0; // ออเดอร์เก่าที่ไม่ได้เก็บราคา ใช้ราคาปัจจุบัน
    const label = p?.label ?? o.productId;
    byProduct[label] ??= { qty: 0, sum: 0 };
    byProduct[label].qty += 1;
    byProduct[label].sum += price;
    total += price;
  }
  return { count: rows.length, total, byProduct };
}

function salesEmbed(title, rep) {
  const lines = Object.entries(rep.byProduct)
    .sort((a, b) => b[1].sum - a[1].sum)
    .map(([label, v]) => `**${label}** — ${v.qty} ชิ้น • ${v.sum.toLocaleString('th-TH')} บาท`);
  return new EmbedBuilder()
    .setTitle(`📊 ${title}`)
    .setColor(0x57f287)
    .setDescription(lines.length ? lines.join('\n') : 'ยังไม่มียอดขายในช่วงนี้')
    .addFields(
      { name: 'ออเดอร์ที่ชำระแล้ว', value: `${rep.count} รายการ`, inline: true },
      { name: 'รายได้รวม', value: `${rep.total.toLocaleString('th-TH')} บาท`, inline: true },
    )
    .setTimestamp();
}

async function sendLogEmbed(embed) {
  if (!LOG_CHANNEL_ID) return;
  const ch = await client.channels.fetch(LOG_CHANNEL_ID).catch(() => null);
  if (ch) await ch.send({ embeds: [embed] }).catch(console.error);
}

// ตรวจทุกนาที ถ้าวันเปลี่ยน (เวลาไทย) ส่งสรุปเมื่อวานเข้าห้อง log ถ้าเป็นวันที่ 1 ส่งสรุปเดือนก่อนด้วย
let lastReportDay = null;
function startDailySummary() {
  if (!DAILY_SUMMARY || !LOG_CHANNEL_ID) return;
  lastReportDay = dayKey(new Date());
  setInterval(async () => {
    try {
      const now = new Date();
      const today = dayKey(now);
      if (today === lastReportDay) return;
      lastReportDay = today;
      const y = periodFilter('yesterday', now);
      await sendLogEmbed(salesEmbed(y.title, salesReport(y.test)));
      if (today.endsWith('-01')) {
        const lm = periodFilter('lastmonth', now);
        await sendLogEmbed(salesEmbed(lm.title, salesReport(lm.test)));
      }
    } catch (err) { console.error('daily summary failed:', err.message); }
  }, 60 * 1000);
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

    // /sales -> สรุปยอดขาย (เฉพาะทีมงาน เห็นคนเดียว)
    if (i.isChatInputCommand() && i.commandName === 'sales') {
      if (!isStaff(i.member)) return i.reply({ content: 'เฉพาะทีมงานเท่านั้น', ephemeral: true });
      const f = periodFilter(i.options.getString('period'));
      return i.reply({ embeds: [salesEmbed(f.title, salesReport(f.test))], ephemeral: true });
    }

    if (i.isButton()) {
      switch (i.customId) {
        case 'buy': {
          const menu = new StringSelectMenuBuilder()
            .setCustomId('select_product')
            .setPlaceholder('เลือกสินค้า')
            .addOptions(PRODUCTS.map((p) => ({
              label: p.label, value: p.id, description: `${p.price} บาท`,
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

          let failReason = null;
          if (SLIPOK_API_KEY && SLIPOK_BRANCH_ID) {
            try {
              const { ok, json } = await verifySlip(order.slipUrl, product.price);
              const d = json.data ?? {};
              const dup = d.transRef && loadOrders().some((o) => o.slipRef === d.transRef && o.id !== order.id);
              const amountOk = d.amount === undefined || Number(d.amount) === product.price;
              const receiverOk = !RECEIVER_MATCH || JSON.stringify(d).includes(RECEIVER_MATCH);
              if (ok && !dup && amountOk && receiverOk) {
                if (ADMIN_CONFIRM) {
                  updateOrder(order.id, { slipRef: d.transRef ?? null });
                  if (!updateOrderUnlessPaid(order.id, { status: 'review' })) return; // แอดมินยืนยันไปแล้วระหว่างรอตรวจ
                  await logSlip(order, product, '✅ SlipOK ตรวจผ่าน (ยอดตรง ไม่ซ้ำ) รอแอดมินกดยืนยัน', 0x57f287);
                  return i.channel.send(`✅ ตรวจสลิปผ่านแล้ว รอแอดมินกดยืนยัน ${STAFF_ROLE_ID ? `<@&${STAFF_ROLE_ID}>` : ''}`);
                }
                updateOrder(order.id, { slipRef: d.transRef ?? null });
                if (isPaidNow(order.id)) return; // แอดมินยืนยันไปแล้ว ไม่ต้องยืนยันซ้ำ
                await logSlip(order, product, '✅ SlipOK ตรวจผ่าน ยืนยันชำระเงินอัตโนมัติ', 0x57f287);
                return completePayment(i.channel, order, 'ตรวจสลิปอัตโนมัติ');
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
          if (!updateOrderUnlessPaid(order.id, { status: 'review' })) return; // แอดมินยืนยันไปแล้ว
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
          await completePayment(i.channel, order, `ยืนยันโดย ${i.user.username}`);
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
          const modal = new ModalBuilder().setCustomId('key_modal').setTitle('ส่งคีย์ให้ลูกค้า').addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('key').setLabel('คีย์')
                .setStyle(TextInputStyle.Paragraph).setMaxLength(1000).setRequired(true),
            ),
          );
          return i.showModal(modal);
        }

        case 'close': {
          const ownerId = i.channel.topic?.split(':')[2];
          if (i.user.id !== ownerId && !isStaff(i.member)) {
            return i.reply({ content: 'คุณไม่มีสิทธิ์ปิดห้องนี้', ephemeral: true });
          }
          await i.reply('🔒 ห้องนี้จะถูกลบใน 5 วินาที...');
          return setTimeout(() => i.channel.delete().catch(console.error), 5000);
        }
      }
    }

    // ส่งฟอร์มคีย์ -> ส่งให้ลูกค้าในห้อง (ไม่เก็บตัวคีย์ไว้ในไฟล์)
    if (i.isModalSubmit() && i.customId === 'key_modal') {
      if (!isStaff(i.member)) return i.reply({ content: 'เฉพาะทีมงานเท่านั้น', ephemeral: true });
      const order = findOrderByChannel(i.channel.id);
      if (!order) return i.reply({ content: 'ไม่พบออเดอร์ของห้องนี้', ephemeral: true });
      healPaid(order);
      const key = i.fields.getTextInputValue('key').trim().replace(/```/g, "'''");
      await i.channel.send({
        content: `<@${order.userId}>`,
        embeds: [new EmbedBuilder().setTitle('🔑 คีย์ของคุณ').setDescription('```\n' + key + '\n```')
          .setColor(0xfee75c).setFooter({ text: 'เก็บคีย์ไว้ ห้ามแชร์ให้ผู้อื่น' })],
      });
      // ส่งลิงก์ห้องวิธีใช้งาน/แก้ปัญหาให้ลูกค้าต่อจากคีย์ทันที (เป็นข้อความแยก ไม่ใส่ในแผงออเดอร์)
      await i.channel.send(
        `📖 วิธีใช้งานเบื้องต้น และวิธีแก้ปัญหา ดูได้ที่ <#${GUIDE_CHANNEL_ID}>`
        + (PANEL_CHANNEL_ID ? `\nถ้ายังแก้ไม่ได้ กดปุ่ม **แจ้งปัญหา** หรือ **Ticket** ที่ <#${PANEL_CHANNEL_ID}>` : ''),
      );
      updateOrder(order.id, { status: 'done', keySentBy: i.user.id, keySentAt: new Date().toISOString() });
      await sendLog(`🔑 ${i.user.username} ส่งคีย์ให้ <@${order.userId}> (ออเดอร์ #${order.id})`);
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
      if (!canDeliver(order)) {
        return i.update({ content: 'ออเดอร์นี้ยังไม่ได้ยืนยันชำระเงิน', components: [] });
      }
      healPaid(order);
      const product = PRODUCTS.find((p) => p.id === i.values[0]);
      await i.deferUpdate();
      const r = await deliverProduct(i.channel, order.userId, product);
      if (!r.ok) return i.editReply({ content: `⚠️ ${r.reason}`, components: [productMenuRow(order)] });
      if (order.status === 'paid') updateOrder(order.id, { status: 'delivered' });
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
        id: Date.now().toString(36), userId: i.user.id, productId: product.id,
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
