const WS_STORAGE_KEY = "mimi_workshop_v1";

let wsData = null;
let wsUser = null;
let wsIsAdmin = false;
// null = 后端没返回这个字段（老版本接口），按「全部可见」兼容；数组（含空数组）就是后端明确的答案
let wsAdminPerms = null;
let wsCarouselTimer = null;
let wsCarouselIndex = 0;
let wsListDraft = { step: 1, image: "", contactImage: "", qaConfirmed: false };
let wsCurrentProductId = null;
let wsFilterGroupId = "all";
let wsFilterMajor = "";
let wsFilterMinor = "";
let wsCatExpanded = {};
let wsWantedSet = new Set();
let wsReopenWantedSet = new Set();
let wsBootstrapping = null; // 进行中的数据加载 Promise，防重复拉取

const WS_WANT_SNAP_KEY = "mimi_ws_want_snapshot_v1";

function closeM(id) {
    const el = document.getElementById(id);
    if (el) el.style.display = "none";
}

function wsEscape(s) {
    return String(s ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

function wsDefaultData() {
    return {
        disclaimer: `<div class="disclaimer-doc">
<h3>法律免责声明</h3>
<p class="disclaimer-basis">本声明依据《中华人民共和国民法典》、《中华人民共和国电子商务法》、《信息网络传播权保护条例》及相关司法解释制定，具有法律约束力。</p>

<div class="disclaimer-section">
<h4>一、服务性质界定</h4>
<ol>
<li>本平台仅为开团信息免费汇总、展示、传播的<strong>中立信息存储空间服务提供者</strong>，不从事商品销售、拼团组织、收款结算、物流配送、售后服务等任何交易行为，不构成电商经营者、销售方、担保方或居间方。</li>
<li>平台不主动审核、核验、担保任何团长身份、资质、授权、履约能力、信誉状况；不审核、不担保任何开团商品的来源、质量、数量、真伪、合规性、安全性、价格合理性、售后保障等信息。</li>
<li>平台不参与分润、不保管交易资金、不介入交易磋商与履行，与团长、用户之间不存在合伙、委托、代理、雇佣等关系。</li>
</ol>
</div>

<div class="disclaimer-section">
<h4>二、信息真实性与合法性免责</h4>
<ol>
<li>平台展示的开团标题、商品描述、规格、价格、库存、发货周期、团长联系方式、参团规则等全部内容，均由团长自行发布、上传、提供，平台未修改、未编辑、未增删核心交易信息。</li>
<li>平台对前述信息的真实性、准确性、完整性、合法性、时效性<strong>不作任何明示或默示保证</strong>，不承担任何虚假宣传、误导消费、侵权违约等相关责任。</li>
<li>用户应自行审慎核实团长身份、商品授权、质检报告、售后政策、退款规则等全部交易要素，自愿判断并承担交易风险。</li>
</ol>
</div>

<div class="disclaimer-section">
<h4>三、交易责任与风险承担</h4>
<ol>
<li>用户基于本平台信息自愿参与拼团、支付款项、达成交易，均视为<strong>自主决策、自担风险</strong>，与本平台无任何法律关联。</li>
<li>因开团交易产生的一切纠纷与损失，包括但不限于：货不对板、质量瑕疵、漏发错发、延迟发货、虚假发货、拒绝售后、退款不能、团长失联跑路、资金损失、人身财产损害、知识产权侵权等，均由用户与团长自行协商解决、自行承担责任。</li>
<li>本平台不承担任何法律责任、违约赔偿责任、侵权责任、连带责任、补充赔偿责任、垫付责任或兜底责任，亦无义务介入调解、举证、维权或赔偿等。</li>
</ol>
</div>

<div class="disclaimer-section">
<h4>四、平台权利与义务边界</h4>
<ol>
<li>平台仅在收到权利人有效侵权通知并提供初步证据后，依法对涉嫌侵权信息采取删除、屏蔽、断开链接等必要措施，此举不代表平台承认过错或承担责任，仅为履行法定义务。</li>
<li>平台有权自行判断并删除违法、违规、侵权、投诉较多或不适宜展示的信息，但无事先审查及持续监控义务，不因此产生担保或注意义务。</li>
<li>平台不提供交易资金托管、担保交易、履约保证等金融或信用服务，用户与团长的资金往来、交付安排均由双方自行负责。</li>
</ol>
</div>

<div class="disclaimer-section">
<h4>五、责任限制与免责</h4>
<ol>
<li>在法律允许的最大范围内，平台明示排除所有明示或默示保证，包括但不限于适销性、特定用途适用性、无权利瑕疵、无安全缺陷等。</li>
<li>平台不对任何直接、间接、偶然、特殊、后续或惩罚性损失承担责任，包括但不限于利润损失、商誉损失、数据损失、机会损失等，即使平台已被告知该等损失的可能性。</li>
<li>因不可抗力、第三方行为、用户自身过错、团长过错导致的一切不利后果，均与本平台无关。</li>
</ol>
</div>

<div class="disclaimer-section">
<h4>六、用户使用与同意条款</h4>
<ol>
<li>凡浏览、查阅、复制、转发、参与本平台任何开团信息，即视为已阅读、充分理解并<strong>不可撤销同意</strong>本免责声明全部条款，自愿接受约束。</li>
<li>用户如不同意本声明，应立即停止使用本平台，并删除相关信息。</li>
<li>本声明可依法更新，一经公示即生效；用户继续使用视为接受更新后版本。</li>
</ol>
</div>

<div class="disclaimer-notice">
<p><strong>重要法律提示：</strong>拼团交易存在资金安全、商品质量、履约保障等多重风险，请谨慎甄别、理性参与、保障自身合法权益。</p>
</div>
</div>`,
        // 这两个原来是占位符，前端一直显示「待设置」；留空让 wsOpenLeaderApply 自己拼真地址
        applyDocUrl: "",
        applyEmail: "",
        categories: [
            { id: "cat_doll", name: "娃娃", subs: ["10cm娃", "15cm娃", "20cm娃", "娃衣", "娃用配件"] },
            { id: "cat_hang", name: "挂件饰品", subs: ["亚克力挂件", "玩偶挂件", "钥匙扣", "发饰", "其他饰品"] },
            { id: "cat_badge", name: "徽章吧唧", subs: ["圆形吧唧", "异形吧唧", "镭射吧唧", "冰箱贴", "徽章展示框"] },
            { id: "cat_figure", name: "摆件收藏", subs: ["亚克力立牌", "CD砖", "亚克力摆件", "相框", "其他摆件"] },
            { id: "cat_paper", name: "纸制品", subs: ["卡册", "明信片", "纸袋", "海报", "贴纸", "手幅"] },
            { id: "cat_bag", name: "包袋", subs: ["杜邦袋", "托特包", "帆布袋", "痛包", "收纳包"] },
            { id: "cat_phone", name: "手机配件", subs: ["手机壳", "平板壳", "气囊支架", "卡套", "耳机壳"] },
            { id: "cat_cheer", name: "应援物", subs: ["打卡棒", "手拉旗", "大扇", "小王扇", "灯牌"] },
            { id: "cat_daily", name: "实用周边", subs: ["杯垫", "文具", "雨伞", "毛毯", "其他"] }
        ],
        groups: [],
        leaders: [],
        products: [],
        applications: [],
        carouselFeatured: [],
        carouselConfig: { customCount: 0, customIds: [], banners: {} },
        nextProductCode: 10001
    };
}

const WS_CAROUSEL_MAX = 5;

/* ========== 团状态机（与 src/lib/workshop.ts 保持一致） ========== */

const WS_STATUS = {
    promo:     { key: "promo",     label: "宣传中", color: "#8C96C6", bg: "#EEF0F8", next: "sample",   occupied: true },
    sample:    { key: "sample",    label: "打样中", color: "#C98A1E", bg: "#FBF3E2", next: "bulk",     occupied: true },
    bulk:      { key: "bulk",      label: "大货中", color: "#3B6FD4", bg: "#E9F0FC", next: "closing",  occupied: true },
    closing:   { key: "closing",   label: "结团",   color: "#D14A63", bg: "#FCEAEE", next: "shipping", occupied: true },
    shipping:  { key: "shipping",  label: "发货中", color: "#1F9A6B", bg: "#E6F6EF", next: "done",     occupied: true },
    done:      { key: "done",      label: "已完成", color: "#6B7280", bg: "#F1F2F4", next: null,       occupied: false },
    cancelled: { key: "cancelled", label: "流团",   color: "#4B5563", bg: "#E8E9EB", next: null,       occupied: false }
};

const WS_STATUS_FLOW = ["promo", "sample", "bulk", "closing", "shipping", "done"];

const WS_CYCLES = {
    fast:     { key: "fast",     label: "快团", total: 25, phases: { promo: 5,  sample: 6,  bulk: 9,  closing: 3,  shipping: 2,  done: 0 } },
    standard: { key: "standard", label: "标准", total: 42, phases: { promo: 7,  sample: 10, bulk: 15, closing: 5,  shipping: 5,  done: 0 } },
    long:     { key: "long",     label: "长团", total: 70, phases: { promo: 10, sample: 15, bulk: 25, closing: 10, shipping: 10, done: 0 } }
};

const WS_TAGS = {
    reorder:   { label: "二开中", auto: true },
    instock:   { label: "现货" },
    limited:   { label: "限量" },
    delayed:   { label: "已延期", expireDays: 7 },
    balance:   { label: "补款中" },
    aftersale: { label: "售后中" }
};

const WS_DAY = 86400000;
const WS_REOPEN_THRESHOLD = 30;

function wsNormalizeStatus(s) {
    return WS_STATUS[s] ? s : "promo";
}

function wsCycleOf(g) {
    return WS_CYCLES[(g && g.cycle) || "standard"] || WS_CYCLES.standard;
}

function wsPhaseDays(g, status) {
    const def = wsCycleOf(g);
    const p = (g && g.phases) || {};
    const v = typeof p[status] === "number" ? p[status] : def.phases[status];
    return typeof v === "number" && v >= 0 ? v : 0;
}

function wsStatusOf(g) {
    if (!g) return WS_STATUS.promo;
    return WS_STATUS[wsNormalizeStatus(g.status)];
}

/** 老数据补字段，保证状态机不会因为缺字段崩 */
function wsMigrateGroup(g) {
    if (!g || typeof g !== "object") return g;
    if (!WS_STATUS[g.status]) {
        g.status = g.active === false ? "done" : "promo";
    }
    if (!WS_CYCLES[g.cycle]) g.cycle = "standard";
    const base = WS_CYCLES[g.cycle].phases;
    const phases = {};
    WS_STATUS_FLOW.forEach((s) => {
        const v = g.phases && typeof g.phases[s] === "number" ? g.phases[s] : base[s];
        phases[s] = v >= 0 ? v : base[s];
    });
    g.phases = phases;
    if (typeof g.round !== "number" || g.round < 1) g.round = 1;
    if (!Array.isArray(g.tags)) g.tags = [];
    if (!Array.isArray(g.history)) g.history = [];
    if (typeof g.reopenWants !== "number") g.reopenWants = 0;
    if (!g.statusChangedAt) g.statusChangedAt = g.startAt || Date.now();
    return g;
}

/** 按周期把团往前推；返回是否改动过 */
function wsAutoAdvanceGroup(g) {
    const def = WS_STATUS[wsNormalizeStatus(g.status)];
    if (!def || !def.next || g.cancelledAt) return false;
    let changed = false;
    let guard = 0;
    while (guard++ < 10) {
        const cur = WS_STATUS[g.status];
        if (!cur || !cur.next) break;
        const days = wsPhaseDays(g, g.status);
        if (days <= 0) break;
        const base = g.statusChangedAt || g.startAt || Date.now();
        const due = base + days * WS_DAY;
        if (Date.now() < due) break;
        g.history = g.history || [];
        g.history.push({ from: g.status, to: cur.next, at: due, auto: true });
        if (g.history.length > 30) g.history = g.history.slice(-30);
        g.status = cur.next;
        g.statusChangedAt = due;
        if (cur.next === "done" || cur.next === "cancelled") {
            g.active = false;
            g.tags = (g.tags || []).filter((t) => t === "aftersale");
        }
        changed = true;
    }
    return changed;
}

/** 当前生效的标签（含自动的「二开中」） */
function wsGroupTags(g) {
    if (!g) return [];
    const out = [];
    if (g.round >= 2) {
        const names = ["二开中", "三开中", "四开中", "五开中"];
        out.push({ key: "reorder", label: names[g.round - 2] || g.round + "开中" });
    }
    (g.tags || []).forEach((k) => {
        const def = WS_TAGS[k];
        if (!def || def.auto) return;
        if (def.expireDays) {
            const from = g.delayedAt || 0;
            if (!from || Date.now() - from > def.expireDays * WS_DAY) return;
        }
        out.push({ key: k, label: def.label });
    });
    return out;
}

/** 状态牌 HTML：主状态 + 附加标签 */
function wsStatusBadgeHtml(g, opts) {
    opts = opts || {};
    const st = wsStatusOf(g);
    const tags = opts.tags === false ? [] : wsGroupTags(g);
    const badge = '<span class="ws-status-badge" style="color:' + st.color + ";background:" + st.bg + ";border-color:" + st.color + '33;">' + wsEscape(st.label) + "</span>";
    const tagHtml = tags.map((t) => '<span class="ws-status-tag">' + wsEscape(t.label) + "</span>").join("");
    return badge + tagHtml;
}

/** 当前阶段还剩几天 */
function wsGroupRemainDays(g) {
    const cur = wsStatusOf(g);
    if (!cur || !cur.next) return null;
    const days = wsPhaseDays(g, g.status);
    if (days <= 0) return null;
    const base = g.statusChangedAt || g.startAt || Date.now();
    return Math.max(0, Math.ceil((base + days * WS_DAY - Date.now()) / WS_DAY));
}

function wsFormatCodeFromNum(n) {
    return "WS-" + String(n).padStart(5, "0");
}

function wsEnsureProductCodes() {
    if (!wsData) return;
    if (typeof wsData.nextProductCode !== "number" || wsData.nextProductCode < 10001) {
        let max = 10000;
        (wsData.products || []).forEach((p) => {
            if (p.codeNum && p.codeNum > max) max = p.codeNum;
        });
        wsData.nextProductCode = max + 1;
    }
    (wsData.products || []).forEach((p) => {
        if (!p.codeNum) {
            p.codeNum = wsData.nextProductCode++;
            p.code = wsFormatCodeFromNum(p.codeNum);
        } else if (!p.code) {
            p.code = wsFormatCodeFromNum(p.codeNum);
        }
    });
}

function wsAllocateProductCode() {
    wsEnsureProductCodes();
    const codeNum = wsData.nextProductCode++;
    return { codeNum, code: wsFormatCodeFromNum(codeNum) };
}

function wsCanSeeProductCode() {
    wsSyncFromMain();
    return wsIsAdmin || wsIsLeader();
}

/** 制品标价：只存一个预估单价，空的时候显示「价格待补」而不是 ¥0 */
function wsPriceText(price) {
    const t = String(price || "").trim();
    return t ? t.replace(/^[¥￥]\s*/, "") : "";
}

function wsPriceHtml(price) {
    const num = wsPriceText(price);
    if (!num) return `<div class="ws-product-price ws-product-price--empty">价格待补</div>`;
    return `<div class="ws-product-price">¥${wsEscape(num)}</div>`;
}

function wsProductCodeHtml(p) {
    if (!wsCanSeeProductCode() || !p?.code) return "";
    return `<span class="ws-product-code">${wsEscape(p.code)}</span>`;
}

function wsFindProductByCode(input) {
    wsEnsureProductCodes();
    const raw = String(input || "").trim().toUpperCase();
    if (!raw) return null;
    const num = parseInt(raw.replace(/^WS-?/i, ""), 10);
    if (!num || Number.isNaN(num)) return null;
    return wsData.products.find((p) => p.codeNum === num) || null;
}

function wsEnsureCarouselConfig() {
    if (!wsData) return;
    const legacy = Array.isArray(wsData.carouselFeatured) ? wsData.carouselFeatured : [];
    if (!wsData.carouselConfig || typeof wsData.carouselConfig !== "object") {
        wsData.carouselConfig = {
            customCount: legacy.length ? Math.min(WS_CAROUSEL_MAX, legacy.length) : 0,
            customIds: legacy.slice(0, WS_CAROUSEL_MAX)
        };
    }
    const cfg = wsData.carouselConfig;
    if (typeof cfg.customCount !== "number") {
        if (cfg.mode === "custom") {
            cfg.customCount = Math.min(WS_CAROUSEL_MAX, (cfg.customIds || []).length || WS_CAROUSEL_MAX);
        } else if (cfg.mode === "want_rank") {
            cfg.customCount = 0;
        } else {
            cfg.customCount = Math.min(WS_CAROUSEL_MAX, (cfg.customIds || []).length);
        }
    }
    cfg.customCount = Math.max(0, Math.min(WS_CAROUSEL_MAX, Math.round(cfg.customCount)));
    cfg.customIds = (cfg.customIds || [])
        .filter((id, i, arr) => id && arr.indexOf(id) === i)
        .slice(0, cfg.customCount);
    delete cfg.mode;
    if (!cfg.banners || typeof cfg.banners !== "object") cfg.banners = {};
    wsData.carouselFeatured = [...cfg.customIds];
}

function wsCarouselBannerSrc(productId) {
    wsEnsureCarouselConfig();
    const banners = wsData.carouselConfig.banners || {};
    if (productId && banners[productId]) return banners[productId];
    const p = wsData.products.find((x) => x.id === productId);
    return (p && p.image) || "";
}

function wsCarouselWantSlots() {
    wsEnsureCarouselConfig();
    return WS_CAROUSEL_MAX - (wsData.carouselConfig.customCount || 0);
}

/* ========== 数据加载（后端 API 为准，localStorage 仅离线缓存兜底） ========== */

/** 同步读取本地缓存，用于首屏立即渲染（数据可能过期，随后被 API 数据覆盖） */
function wsLoadCache() {
    try {
        const raw = localStorage.getItem(WS_STORAGE_KEY);
        wsData = raw ? JSON.parse(raw) : wsDefaultData();
    } catch {
        wsData = wsDefaultData();
    }
    if (!wsData.categories?.length) wsData.categories = wsDefaultData().categories;
    if (!wsData.disclaimer) wsData.disclaimer = wsDefaultData().disclaimer;
    wsEnsureCarouselConfig();
    wsEnsureProductCodes();
}

/** 进入页面：从后端拉取全量数据 */
async function wsBootstrap() {
    const data = await apiWsBootstrap();
    wsData = wsData || wsDefaultData();
    // 免责声明等本地默认值保留
    const defaults = wsDefaultData();
    wsData.disclaimer = wsData.disclaimer || defaults.disclaimer;
    // 后端给了就用后端的，没给才退回默认（默认是空，由前端拼真实地址）
    wsData.applyDocUrl = wsData.applyDocUrl || defaults.applyDocUrl;
    wsData.applyEmail = wsData.applyEmail || defaults.applyEmail;

    wsData.products = data.products || [];
    // 团：补全状态机字段，再按周期自动推进（只动内存，落库由后端负责）
    wsData.groups = (data.groups || []).map((g) => wsMigrateGroup(g));
    wsData.groups.forEach((g) => wsAutoAdvanceGroup(g));
    wsData.leaders = data.leaders || [];
    wsData.applications = data.applications || [];
    wsData.categories = (data.categories && data.categories.length) ? data.categories : defaults.categories;
    wsData.carouselConfig = {
        customCount: data.carousel?.customCount ?? 0,
        customIds: data.carousel?.customIds || [],
        banners: data.carousel?.banners || {}
    };
    wsData.carouselFeatured = [...wsData.carouselConfig.customIds];

    // 当前用户身份（后端按 token 解析，含 userId）
    const u = data.user || {};
    wsUser = wsUser || { name: u.name || "", type: u.isAdmin ? "admin" : "user", uid: u.uid };
    wsUser.uid = u.uid || wsUser.uid;
    wsUser.name = u.name || wsUser.name;
    wsUser.type = u.isAdmin ? "admin" : "user";
    wsIsAdmin = !!u.isAdmin;
    if (Array.isArray(u.adminPerms)) wsAdminPerms = u.adminPerms;
    wsUser.isLeader = !!u.isLeader;

    // 我点过「想要」的商品
    wsWantedSet = new Set(data.wantedIds || []);
    // 我点过「想要重开」的团
    wsReopenWantedSet = new Set(data.reopenWantedIds || []);

    wsEnsureCarouselConfig();
    wsEnsureProductCodes();
    wsSaveCache();
    wsHandleWantNotice();
    return data;
}

/** 写操作后刷新本地状态并重绘 */
async function wsRefresh() {
    try {
        await wsBootstrap();
    } catch (err) {
        console.warn("刷新作坊数据失败:", err);
        throw err;
    }
    wsUpdateToolbar();
    wsRenderAll();
    if (typeof wsRenderAdmin === "function" && document.getElementById("modalWsAdmin")?.style.display === "flex") {
        wsRenderAdmin();
    }
}

function wsLoad() {
    // 兼容旧调用：先读缓存立刻渲染，再异步拉取 API
    wsLoadCache();
    wsBootstrap()
        .then(() => {
            wsUpdateToolbar();
            wsRenderAll();
        })
        .catch((err) => {
            console.warn("作坊数据加载失败，使用本地缓存:", err);
        });
}

/** localStorage 仅作离线缓存；核心数据以后端为准 */
function wsSave() {
    wsSaveCache();
}

function wsSaveCache() {
    try {
        wsEnsureCarouselConfig();
        localStorage.setItem(WS_STORAGE_KEY, JSON.stringify(wsData));
    } catch (e) {
        // 存储失败（如 base64 图片过大）不影响主流程
        console.warn("本地缓存写入失败:", e);
    }
}

function wsIsLeader() {
    if (!wsUser) return false;
    if (wsUser.isLeader) return true;
    const l = wsLeaderRecord();
    if (!l) return false;
    if (l.expiresAt && Date.now() > l.expiresAt) return false;
    return true;
}

function wsLeaderRecord() {
    if (!wsUser) return null;
    // 优先按用户 id 匹配（后端 leaders 数据带 uid）
    return (
        (wsUser.uid && wsData.leaders.find((x) => x.uid === wsUser.uid && x.active !== false)) ||
        wsData.leaders.find((x) => x.user === wsUser.name && x.active !== false) ||
        null
    );
}

function wsLeaderGroups() {
    const rec = wsLeaderRecord();
    if (!rec) return [];
    return (rec.groupIds || [])
        .map((id) => wsData.groups.find((g) => g.id === id))
        .filter(Boolean);
}

function wsFormatDate(ts) {
    if (!ts) return "未设置";
    const d = new Date(ts);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** 团是否已过期：过了结束日，但状态机还没推到「已完成 / 流团」 */
function wsIsGroupExpired(g) {
    if (!g || !g.endAt) return false;
    return Date.now() > g.endAt;
}

/**
 * 在售制品。
 * opts.includeExpired=true 时把过期团的制品也放出来（逛团页要用，沉底+变暗），
 * 默认不含，轮播、想要榜这些推广位不该出现已经结束的团。
 */
function wsVisibleProducts(opts) {
    opts = opts || {};
    const now = Date.now();
    return wsData.products.filter((p) => {
        if (p.status === "offline") return false;
        // 待审核制品只对管理员和提交者可见
        if (p.status === "pending") {
            if (!wsIsAdmin && wsUser?.name !== p.leaderUser) return false;
        }
        const g = wsData.groups.find((x) => x.id === p.groupId);
        if (!g || !g.active) return false;
        if (g.startAt && now < g.startAt) return false;
        if (p.listedUntil && now > p.listedUntil) return false;
        if (wsIsGroupExpired(g)) return !!opts.includeExpired;
        return true;
    });
}

function wsProductWantCount(p) {
    return p.wantCount || 0;
}

function wsWantRankProducts(excludeIds, n) {
    const used = new Set(excludeIds || []);
    // 想要榜允许已结束的团上榜：制品过期了，大家还是可以「想要」它复刻
    return [...wsVisibleProducts({ includeExpired: true })]
        .filter((p) => !used.has(p.id))
        .sort((a, b) => wsProductWantCount(b) - wsProductWantCount(a))
        .slice(0, n);
}

function wsCarouselItems() {
    wsEnsureCarouselConfig();
    const cfg = wsData.carouselConfig;
    const customCount = cfg.customCount || 0;
    const customIds = (cfg.customIds || []).slice(0, customCount);
    const visMap = new Map(wsVisibleProducts().map((p) => [p.id, p]));
    const items = [];
    const used = new Set();

    customIds.forEach((id) => {
        const p = visMap.get(id);
        if (p && !used.has(p.id)) {
            items.push({ type: "featured", product: p });
            used.add(p.id);
        }
    });

    const wantSlots = WS_CAROUSEL_MAX - customCount;
    if (wantSlots > 0) {
        wsWantRankProducts(customIds, wantSlots).forEach((p) => {
            items.push({ type: "hot", product: p });
        });
    }

    return items;
}

function wsIsInCarouselCustom(pid) {
    wsEnsureCarouselConfig();
    return (wsData.carouselConfig.customIds || []).includes(pid);
}

function wsCarouselModeLabel() {
    wsEnsureCarouselConfig();
    const n = wsData.carouselConfig.customCount || 0;
    const w = WS_CAROUSEL_MAX - n;
    if (n === 0) return `想要榜×${w}`;
    if (w === 0) return `自定义×${n}`;
    return `${n}自定义+${w}想要榜`;
}

function wsReadFileAsDataURL(input, kind, cb) {
    if (!input.files?.[0]) return;
    var file = input.files[0];
    if (file.size > 5 * 1024 * 1024) { alert("图片超过 5MB，无法上传"); input.value = ""; return; }
    if (file.size > 1 * 1024 * 1024) { if (!confirm("图片超过 1MB，建议压缩后再上传，是否继续？")) { input.value = ""; return; } }
    // 优先使用 API 上传到对象存储，失败则回退到 base64
    apiUploadImage(file, kind)
        .then((url) => cb(url))
        .catch((err) => {
            console.warn("图片上传失败，回退到本地存储:", err);
            const r = new FileReader();
            r.onload = (e) => cb(e.target.result);
            r.readAsDataURL(input.files[0]);
        });
}

/* ========== 登录态（iframe URL 注入 token，无独立登录页） ========== */

/** 从 URL query 解析主站注入的登录态 */
function wsSyncFromMain() {
    let token = "", username = "", role = "user";
    try {
        const p = new URLSearchParams(window.location.search);
        token = p.get("token") || "";
        username = p.get("username") || "";
        role = p.get("role") || "user";
    } catch (e) { /* ignore */ }

    // 兜底：课程表页同域脚本里的 currentUser
    if (!token && typeof currentUser !== "undefined" && currentUser) {
        username = currentUser.name;
        role = currentUser.type === "admin" || currentUser.type === "super" ? "admin" : "user";
    }

    if (token && typeof apiSetToken === "function") apiSetToken(token);

    if (username) {
        wsUser = wsUser || {};
        wsUser.name = username;
        wsUser.type = (role === "admin" || role === "super" || role === "super_admin") ? "admin" : "user";
        wsIsAdmin = wsUser.type === "admin";
        wsUser.isAdmin = wsIsAdmin;
    }
}

/** 是否有可用登录态（URL 带 token，或主站 currentUser 存在） */
function wsHasAuth() {
    try {
        const p = new URLSearchParams(window.location.search);
        if (p.get("token")) return true;
    } catch (e) { /* ignore */ }
    return typeof currentUser !== "undefined" && !!currentUser;
}

/** 独立访问（未从米米宇宙进入）提示 */
function wsShowEnterHint() {
    const page = document.getElementById("pageW");
    if (!page) {
        alert("请从米米宇宙进入米米小作坊");
        return;
    }
    page.innerHTML = `<div style="max-width:320px;margin:80px auto;text-align:center;color:#666;line-height:1.8;padding:24px;">
        <div style="font-size:40px;margin-bottom:12px;">🏠</div>
        <h3 style="color:#333;">请从米米宇宙进入</h3>
        <p style="font-size:13px;">米米小作坊已接入米米宇宙账号体系，<br>请在米米宇宙 App 中打开本页面。</p>
    </div>`;
}

/** 管理员：设置微博Cookie（保留 localStorage） */
function wsAdminSetCookie() {
    const current = localStorage.getItem("mimi_weibo_sub_cookie") || "";
    const val = prompt("请粘贴微博 SUB Cookie 值（_2A25开头）：", current);
    if (val === null) return;
    if (val.trim()) {
        localStorage.setItem("mimi_weibo_sub_cookie", val.trim());
        alert("Cookie 已保存！立即生效。");
    } else {
        localStorage.removeItem("mimi_weibo_sub_cookie");
        alert("Cookie 已清除。");
    }
}

/** 当前管理员是否拥有某项小作坊权限（后端会二次校验，这里只控制显示） */
function wsHasPerm(perm) {
    if (!wsIsAdmin) return false;
    // 后端明确返回了空数组 = 这个管理员一项权限都没有，不能放行
    if (wsAdminPerms === null) return true;
    return wsAdminPerms.indexOf(perm) !== -1;
}

/** 是否至少有一项小作坊管理权限 */
function wsHasAnyWorkshopPerm() {
    return (
        wsHasPerm("workshop_leader_review") ||
        wsHasPerm("workshop_group_manage") ||
        wsHasPerm("workshop_product_review") ||
        wsHasPerm("workshop_content_manage")
    );
}

function wsUpdateToolbar() {
    wsSyncFromMain();
    const listBtn = document.getElementById("wsListBtn");
    const leaderBtn = document.getElementById("wsLeaderBtn");
    const adminBtn = document.getElementById("wsAdminBtn");
    // 团长后台只团长本人可见，管理后台只对有小作坊管理权限的管理员可见
    if (listBtn) listBtn.style.display = wsIsLeader() ? "block" : "none";
    if (leaderBtn) leaderBtn.style.display = wsIsLeader() ? "block" : "none";
    if (adminBtn) adminBtn.style.display = wsHasAnyWorkshopPerm() ? "block" : "none";
}

/** 作坊在 iframe 里，主页要父页面开，用 postMessage 递上去 */
function wsOpenProfile(name) {
    const n = String(name || "").trim();
    if (!n) return;
    try {
        window.parent.postMessage({ type: "mimi:openProfile", username: n }, "*");
    } catch (e) {
        console.warn("打开主页失败", e);
    }
}

function wsOpenMyProfile() {
    wsOpenProfile((wsUser && wsUser.name) || "");
}

/** 侧栏「更多」折叠：免责声明 / 团长申请 / 团长后台 / 管理后台 / 通知 */
function wsToggleMore(force) {
    const list = document.getElementById("wsMoreList");
    const btn = document.getElementById("wsMoreToggle");
    if (!list) return;
    const open = typeof force === "boolean" ? force : list.hidden;
    list.hidden = !open;
    if (btn) {
        btn.setAttribute("aria-expanded", open ? "true" : "false");
        btn.classList.toggle("open", open);
    }
}

/** 从聚合页直达「我的」子页：仅切换现有原生视图，不改样式/布局 */
function wsApplyInitialMyTab() {
    const tab = new URLSearchParams(window.location.search).get("initialMyTab");
    if (!tab || !wsUser) return;
    // 「我参与的团」：团长直达团长后台；普通用户回退到「我的想要」里的团列表
    if (tab === "joined" && wsUser.isLeader) {
        wsOpenLeaderPanel();
        return;
    }
    wsOpenWantedList();
}

/** 进入小作坊页面（core.js 在 workshopOnly 模式 / 切到 W 页时调用） */
function wsEnterPage() {
    wsSyncFromMain();
    if (!wsHasAuth()) {
        wsShowEnterHint();
        return;
    }
    // 先用缓存首屏渲染
    wsLoadCache();
    wsUpdateToolbar();
    wsRenderAll();
    // 再拉后端数据（同一时刻只允许一个在途请求）
    if (!wsBootstrapping) {
        wsBootstrapping = wsBootstrap()
            .then(() => {
                wsUpdateToolbar();
                wsRenderAll();
                wsApplyInitialMyTab();
            })
            .catch((err) => {
                console.warn("作坊数据加载失败:", err);
                if (/登录|过期|401/.test(String(err && err.message))) {
                    alert("登录已过期，请重新从米米宇宙进入");
                }
            })
            .finally(() => { wsBootstrapping = null; });
    }
    wsShowDisclaimer(false);
}

function wsLeavePage() {
    clearInterval(wsCarouselTimer);
    wsCarouselTimer = null;
}

/* ========== 免责弹窗 ========== */
function wsShowDisclaimer(forceShow) {
    if (!forceShow && localStorage.getItem("ws_disclaimer_ok")) {
        wsRenderAll();
        return;
    }
    const body = document.getElementById("wsDisclaimerBody");
    const btn = document.getElementById("wsDisclaimerOk");
    if (!body || !btn) {
        wsRenderAll();
        return;
    }
    body.innerHTML = wsData.disclaimer;
    body.scrollTop = 0;
    // 多种事件兜底：iframe 内 onscroll 在部分机型（尤其触摸滚动）可能不触发，
    // 同时监听 wheel/touchmove/resize，图片加载后高度变化也重新检测
    body.onscroll = wsCheckDisclaimerScroll;
    body.onwheel = wsCheckDisclaimerScroll;
    body.ontouchmove = () => setTimeout(wsCheckDisclaimerScroll, 60);
    window.addEventListener("resize", wsCheckDisclaimerScroll);
    body.querySelectorAll("img").forEach((img) => { img.onload = wsCheckDisclaimerScroll; });
    btn.disabled = true;
    btn.classList.remove("btn-ui-primary");
    btn.classList.add("btn-ui-secondary");
    document.getElementById("wsDisclaimerHint").textContent = "请滚动至底部阅读全文";
    document.getElementById("wsDisclaimerHint").classList.remove("ready");
    document.getElementById("modalWsDisclaimer").style.display = "flex";
    // 多次延迟检测：字体/布局完成前后各检一次；内容不足一屏（无需滚动）直接放行
    setTimeout(wsCheckDisclaimerScroll, 100);
    setTimeout(wsCheckDisclaimerScroll, 400);
}

function wsCheckDisclaimerScroll() {
    const body = document.getElementById("wsDisclaimerBody");
    const hint = document.getElementById("wsDisclaimerHint");
    const btn = document.getElementById("wsDisclaimerOk");
    if (!body || !btn || !hint) return;
    // 内容不足一屏（没有滚动条）→ 视为已读完
    const noScroll = body.scrollHeight <= body.clientHeight + 8;
    const atBottom = noScroll || body.scrollTop + body.clientHeight >= body.scrollHeight - 8;
    if (atBottom) {
        hint.textContent = "已阅读完毕，可点击确定进入";
        hint.classList.add("ready");
        btn.disabled = false;
        btn.classList.remove("btn-ui-secondary");
        btn.classList.add("btn-ui-primary");
    }
}

function wsCloseDisclaimer() {
    localStorage.setItem("ws_disclaimer_ok", "1");
    window.removeEventListener("resize", wsCheckDisclaimerScroll);
    closeM("modalWsDisclaimer");
    wsRenderAll();
}

function wsReShowDisclaimer() {
    wsShowDisclaimer(true);
}

/* ========== 渲染 ========== */
function wsRenderAll() {
    wsRenderCarousel();
    wsRenderCategoryTree();
    wsRenderGroupTabs();
    wsRenderProductGrid();
    wsRenderArchivedSection();
}

function wsUpdateFeaturedHint() {
    const hint = document.querySelector(".ws-featured-hint");
    if (!hint) return;
    wsEnsureCarouselConfig();
    const n = wsData.carouselConfig.customCount || 0;
    const w = WS_CAROUSEL_MAX - n;
    hint.textContent =
        n === 0
            ? `想要榜 TOP${w} · 自动更新 · 点击查看`
            : w === 0
                ? `管理员自定义 ${n} 个 · 点击查看`
                : `${n} 个自定义 + ${w} 个想要榜 · 点击查看`;
}

function wsRenderCarousel() {
    wsUpdateFeaturedHint();
    const items = wsCarouselItems();
    const card = document.getElementById("wsNoticeCard");
    const img = document.getElementById("wsNoticeImg");
    const tagEl = document.getElementById("wsNoticeTag");
    const nameEl = document.getElementById("wsNoticeName");
    const descEl = document.getElementById("wsNoticeDesc");
    const dots = document.getElementById("wsCarouselDots");
    if (!card || !img || !tagEl || !nameEl) return;
    if (!items.length) {
        img.src = "";
        img.style.display = "none";
        tagEl.textContent = "通知";
        nameEl.textContent = "暂无推荐";
        if (descEl) descEl.textContent = "上架商品后将在此展示";
        card.onclick = null;
        card.classList.remove("ws-notice-has-img");
        card.classList.add("ws-notice-empty");
        if (dots) dots.innerHTML = "";
        return;
    }
    card.classList.remove("ws-notice-empty");
    if (wsCarouselIndex >= items.length) wsCarouselIndex = 0;
    const item = items[wsCarouselIndex];
    const p = item.product;
    const bannerSrc = wsCarouselBannerSrc(p.id);
    img.style.display = bannerSrc ? "block" : "none";
    img.src = bannerSrc;
    card.classList.toggle("ws-notice-has-img", !!bannerSrc);
    tagEl.textContent = item.type === "featured" ? "精选" : "热门";
    nameEl.textContent = p.name || "";
    if (descEl) {
        const raw = (p.desc || "").trim();
        descEl.textContent = raw
            ? (raw.length > 72 ? raw.slice(0, 72) + "…" : raw)
            : "点击进入查看详情";
    }
    card.onclick = () => wsOpenProduct(p.id);
    if (dots) {
        dots.innerHTML = items.map((_, i) => `<span class="ws-carousel-dot ${i === wsCarouselIndex ? "active" : ""}"></span>`).join("");
    }
    clearInterval(wsCarouselTimer);
    wsCarouselTimer = setInterval(() => {
        wsCarouselIndex = (wsCarouselIndex + 1) % items.length;
        wsRenderCarousel();
    }, 5000);
}

/**
 * 淘宝式逛团：平时不铺一排团标签，页面只有商品。
 * 只有从团榜 / 想要通知点进来需要「只看某个团」时，才冒出一条可关闭的提示。
 */
function wsRenderGroupTabs() {
    const wrap = document.getElementById("wsGroupTabs");
    if (!wrap) return;
    const g = wsFilterGroupId === "all" ? null : wsData.groups.find((x) => x.id === wsFilterGroupId);
    if (!g) {
        if (wsFilterGroupId !== "all") wsFilterGroupId = "all";
        wrap.innerHTML = "";
        wrap.style.display = "none";
        return;
    }
    wrap.style.display = "";
    const st = wsStatusOf(g);
    wrap.innerHTML = `<span class="ws-group-chip">只看 <i class="ws-group-dot" style="background:${st.color};"></i>${wsEscape(g.name)}<b class="ws-group-chip-x" role="button" aria-label="取消筛选" onclick="wsSetGroupFilter('all')">×</b></span>`;
}

function wsSetGroupFilter(id) {
    wsFilterGroupId = id;
    wsRenderGroupTabs();
    wsRenderProductGrid();
}

/** 分类文案：两个字段任一为空时不要漏出「 · 」这种半截符号 */
function wsCatText(p) {
    const t = [p && p.majorCat, p && p.minorCat].filter(Boolean).join(" · ");
    return t || "未分类";
}

function wsRenderProductGrid() {
    const grid = document.getElementById("wsProductGrid");
    let list = wsVisibleProducts({ includeExpired: true });
    if (wsFilterGroupId !== "all") list = list.filter((p) => p.groupId === wsFilterGroupId);
    if (wsFilterMajor) list = list.filter((p) => p.majorCat === wsFilterMajor);
    if (wsFilterMinor) list = list.filter((p) => p.minorCat === wsFilterMinor);

    // 过期团的制品不再隐藏，而是沉到最底下、图片压暗，
    // 免得一个团过期之后它的制品既不在主网格也不在归档区，凭空消失。
    const liveList = [];
    const expiredList = [];
    list.forEach((p) => {
        const g = wsData.groups.find((x) => x.id === p.groupId);
        (wsIsGroupExpired(g) ? expiredList : liveList).push(p);
    });
    list = liveList.concat(expiredList);

    if (!list.length) {
        const tip = wsFilterMinor
            ? `「${wsFilterMinor}」还没有制品`
            : wsFilterMajor
                ? `「${wsFilterMajor}」这个分类还没有制品`
                : "暂无制品展示";
        grid.innerHTML = `<div class="ws-grid-empty" style="grid-column:1/-1;">${wsEscape(tip)}<span>团长上架后就会出现在这里</span></div>`;
        return;
    }
    grid.innerHTML = list.map((p) => {
        const g = wsData.groups.find((x) => x.id === p.groupId);
        const isExpired = wsIsGroupExpired(g);
        const cls = [p.status === "gray" ? "grayed" : "", isExpired ? "expired" : ""].filter(Boolean).join(" ");
        const pendingBadge = p.status === "pending" ? `<span class="ws-pending-badge">待审核</span>` : "";
        const expiredBadge = isExpired ? `<span class="ws-expired-badge">已下架 · 团已结束</span>` : "";
        const st = wsStatusOf(g);
        const statusChip = g
            ? `<span class="ws-card-status" style="color:${st.color};background:${st.bg};">${wsEscape(st.label)}</span>`
            : "";
        return `<div class="ws-product-card ${cls}" onclick="wsOpenProduct('${p.id}')">
            ${pendingBadge}
            ${expiredBadge}
            <span class="ws-want-badge">想要 ${wsProductWantCount(p)}</span>
            ${wsProductCodeHtml(p)}
            <img class="ws-product-img" src="${p.image || ""}" alt="">
            <div class="ws-product-body">
                ${wsPriceHtml(p.price)}
                <div class="ws-product-name">${wsEscape(p.name)}</div>
                <div class="ws-product-meta">${wsEscape(wsCatText(p))}</div>
                ${statusChip}
            </div>
        </div>`;
    }).join("");
}

/* ========== 排行榜：总榜 / 分类榜 / 团榜 ========== */

let wsView = "grid";
let wsRankScopeKey = "product";

function wsSwitchView(v) {
    wsView = v === "rank" ? "rank" : "grid";
    const tabs = document.getElementById("wsGroupTabs");
    const grid = document.getElementById("wsProductGrid");
    const panel = document.getElementById("wsRankPanel");
    const gb = document.getElementById("wsViewGridBtn");
    const rb = document.getElementById("wsViewRankBtn");
    if (tabs) tabs.style.display = wsView === "grid" ? "" : "none";
    if (grid) grid.style.display = wsView === "grid" ? "" : "none";
    if (panel) panel.style.display = wsView === "rank" ? "" : "none";
    if (gb) gb.classList.toggle("active", wsView === "grid");
    if (rb) rb.classList.toggle("active", wsView === "rank");
    if (wsView === "rank") wsRenderRank();
}

function wsRankSetScope(s) {
    wsRankScopeKey = s === "group" ? "group" : "product";
    document.querySelectorAll(".ws-rank-tab").forEach((b) => {
        b.classList.toggle("active", b.dataset.scope === wsRankScopeKey);
    });
    wsRenderRank();
}

/** 上榜范围：在售制品，且所属团没结团归档、没流团、没过结束日 */
function wsRankProducts() {
    const live = {};
    (wsData.groups || []).forEach((g) => {
        const st = wsStatusOf(g);
        if (st.key === "cancelled" || st.key === "done") return;
        // 过了结束日的团不再参与排名，制品本身还能在逛团页看到（变灰）
        if (wsIsGroupExpired(g)) return;
        live[g.id] = g;
    });
    return (wsData.products || []).filter((p) => p.status === "active" && live[p.groupId]);
}

/** 想要数降序；一样多的，开团时间新的排前面 */
function wsRankSort(a, b) {
    const wa = a.wantCount || 0;
    const wb = b.wantCount || 0;
    if (wb !== wa) return wb - wa;
    return (b.createdAt || 0) - (a.createdAt || 0);
}

function wsRankRow(p, i) {
    const g = wsData.groups.find((x) => x.id === p.groupId);
    const st = wsStatusOf(g);
    return `<div class="ws-rank-row" onclick="wsOpenProduct('${p.id}')">
        <span class="ws-rank-no${i < 3 ? " top" + (i + 1) : ""}">${i + 1}</span>
        <img class="ws-rank-thumb" src="${p.image || ""}" alt="">
        <div class="ws-rank-info">
            <div class="ws-rank-name">${wsEscape(p.name)}</div>
            <div class="ws-rank-meta">${g ? wsEscape(g.name) : ""} · ${wsEscape(wsCatText(p))} <span class="ws-card-status" style="color:${st.color};background:${st.bg};">${wsEscape(st.label)}</span></div>
        </div>
        <span class="ws-rank-want">${wsProductWantCount(p)}</span>
    </div>`;
}

function wsRenderRank() {
    const body = document.getElementById("wsRankBody");
    if (!body) return;
    if (wsRankScopeKey === "group") return wsRenderGroupRank(body);

    const list = wsRankProducts().sort(wsRankSort);
    let html = `<div class="ws-rank-section"><h4 class="ws-rank-title">总榜 · 全部在售制品</h4>`;
    html += list.slice(0, 20).map(wsRankRow).join("") || `<div class="ws-rank-empty">还没有制品上榜</div>`;
    html += `</div>`;

    const byCat = {};
    list.forEach((p) => {
        const k = p.majorCat || "未分类";
        (byCat[k] = byCat[k] || []).push(p);
    });
    Object.keys(byCat).forEach((k) => {
        const arr = byCat[k];
        if (arr.length < 2) return;
        html += `<div class="ws-rank-section"><h4 class="ws-rank-title">${wsEscape(k)}榜 · 前 10</h4>`;
        html += arr.slice(0, 10).map(wsRankRow).join("");
        html += `</div>`;
    });
    body.innerHTML = html;
}

function wsRenderGroupRank(body) {
    const acc = {};
    wsRankProducts().forEach((p) => {
        const g = wsData.groups.find((x) => x.id === p.groupId);
        if (!g) return;
        if (!acc[g.id]) acc[g.id] = { g, want: 0, count: 0 };
        acc[g.id].want += p.wantCount || 0;
        acc[g.id].count += 1;
    });
    const rows = Object.values(acc).sort((a, b) => {
        if (b.want !== a.want) return b.want - a.want;
        return (b.g.startAt || 0) - (a.g.startAt || 0);
    });

    let html = `<div class="ws-rank-section"><h4 class="ws-rank-title">团榜 · 团内制品想要数合计</h4>`;
    html += rows.map((r, i) => {
        const st = wsStatusOf(r.g);
        return `<div class="ws-rank-row" onclick="wsSwitchView('grid');wsSetGroupFilter('${r.g.id}');">
            <span class="ws-rank-no${i < 3 ? " top" + (i + 1) : ""}">${i + 1}</span>
            <div class="ws-rank-info">
                <div class="ws-rank-name">${wsEscape(r.g.name)} <span class="ws-card-status" style="color:${st.color};background:${st.bg};">${wsEscape(st.label)}</span></div>
                <div class="ws-rank-meta">团长 <a href="javascript:void(0)" onclick="wsOpenProfile('${wsEscape(r.g.leaderUser)}')" style="color:inherit;">${wsEscape(r.g.leaderUser)}</a> · ${r.count} 个制品</div>
            </div>
            <span class="ws-rank-want">${r.want}</span>
        </div>`;
    }).join("") || `<div class="ws-rank-empty">还没有团上榜</div>`;
    html += `</div>`;
    body.innerHTML = html;
}

/* ========== 我的想要 & 状态变化提醒 ========== */

let wsWantNoticeChecked = false;

/** 我想要的制品，按团归堆 */
function wsWantedGroups() {
    const map = {};
    (wsData.products || []).forEach((p) => {
        if (!wsWantedSet.has(p.id)) return;
        const g = (wsData.groups || []).find((x) => x.id === p.groupId);
        if (!g) return;
        if (!map[g.id]) map[g.id] = { group: g, products: [] };
        map[g.id].products.push(p);
    });
    const arr = Object.values(map);
    arr.sort((a, b) => {
        const oa = wsStatusOf(a.group).occupied ? 1 : 0;
        const ob = wsStatusOf(b.group).occupied ? 1 : 0;
        if (oa !== ob) return ob - oa;
        return (b.group.startAt || 0) - (a.group.startAt || 0);
    });
    return arr;
}

function wsOpenWantedList() {
    const m = document.getElementById("modalWsWanted");
    if (!m) return;
    m.style.display = "flex";
    wsRenderWantedList();
}

function wsRenderWantedList() {
    const body = document.getElementById("wsWantedBody");
    if (!body) return;
    const list = wsWantedGroups();
    if (!list.length) {
        body.innerHTML = '<div class="ws-rank-empty">还没有点过想要。看到喜欢的点一下 🤍。</div>';
        return;
    }

    const block = (arr, title) => {
        if (!arr.length) return "";
        let h = '<div class="ws-rank-title" style="margin-top:6px;">' + title + " · " + arr.length + " 个团</div>";
        h += arr.map((x) => {
            const st = wsStatusOf(x.group);
            const remain = wsGroupRemainDays(x.group);
            const prods = x.products.map((p) =>
                '<div class="ws-leader-product-row" onclick="closeM(\'modalWsWanted\');wsOpenProduct(\'' + p.id + '\')">' +
                "<span>" + wsEscape(p.name) + "</span><span>想要 " + wsProductWantCount(p) + "</span></div>"
            ).join("");
            const meta = st.occupied
                ? (remain === null ? st.label : "还剩 " + remain + " 天")
                : "已下架";
            return '<div class="ws-rank-section" style="margin-bottom:12px;">' +
                '<div class="ws-list-row"><span style="font-weight:700;">' + wsEscape(x.group.name) + "</span><span>" + wsStatusBadgeHtml(x.group) + "</span></div>" +
                '<div class="ws-rank-meta">' + meta + (x.group.round > 1 ? " · 第 " + x.group.round + " 轮" : "") + "</div>" +
                prods +
                "</div>";
        }).join("");
        return h;
    };

    const active = list.filter((x) => wsStatusOf(x.group).occupied);
    const ended = list.filter((x) => !wsStatusOf(x.group).occupied);
    body.innerHTML = block(active, "正在开") + block(ended, "已下架");
}

function wsWantSnapshotRead() {
    try {
        const raw = localStorage.getItem(WS_WANT_SNAP_KEY);
        return raw ? JSON.parse(raw) : {};
    } catch (e) {
        return {};
    }
}

function wsSaveWantSnapshot() {
    const snap = {};
    wsWantedGroups().forEach((x) => {
        snap[x.group.id] = { status: wsStatusOf(x.group).key, round: x.group.round || 1 };
    });
    try {
        localStorage.setItem(WS_WANT_SNAP_KEY, JSON.stringify(snap));
    } catch (e) {}
}

/** 比对上次快照：主状态变化 + 开了新一轮，才提醒 */
function wsCheckWantChanges() {
    const prev = wsWantSnapshotRead();
    const out = [];
    wsWantedGroups().forEach((x) => {
        const g = x.group;
        const st = wsStatusOf(g);
        const old = prev[g.id];
        if (!old) return;
        if (old.status !== st.key) {
            const fromLabel = WS_STATUS[old.status] ? WS_STATUS[old.status].label : old.status;
            out.push({ group: g, text: fromLabel + " → " + st.label });
        } else if ((old.round || 1) !== (g.round || 1) && st.occupied) {
            out.push({ group: g, text: "第 " + g.round + " 轮开了" });
        }
    });
    return out;
}

function wsShowWantChanges(changes) {
    const modal = document.getElementById("modalWsWantNotice");
    const body = document.getElementById("wsWantNoticeBody");
    if (!modal || !body || !changes.length) return;
    body.innerHTML = changes.map((c) => {
        const st = wsStatusOf(c.group);
        return '<div class="ws-rank-row" onclick="closeM(\'modalWsWantNotice\');wsSwitchView(\'grid\');wsSetGroupFilter(\'' + c.group.id + '\')">' +
            '<div class="ws-rank-info">' +
            '<div class="ws-rank-name">' + wsEscape(c.group.name) + "</div>" +
            '<div class="ws-rank-meta">' + wsEscape(c.text) + ' <span class="ws-card-status" style="color:' + st.color + ";background:" + st.bg + ';">' + wsEscape(st.label) + "</span></div>" +
            "</div>" +
            '<span class="ws-rank-want">›</span>' +
            "</div>";
    }).join("");
    modal.style.display = "flex";
}

/** 打开网页时检查一次，检查完更新快照 */
function wsHandleWantNotice() {
    if (wsWantNoticeChecked) {
        wsSaveWantSnapshot();
        return;
    }
    wsWantNoticeChecked = true;
    let changes = [];
    try {
        changes = wsCheckWantChanges();
    } catch (e) {
        changes = [];
    }
    wsSaveWantSnapshot();
    if (changes.length) {
        setTimeout(() => wsShowWantChanges(changes), 700);
    }
}

/* ========== 已下架分区 ========== */

/** 已完成 / 流团的团，单独归到「已下架」 */
function wsArchivedGroups() {
    return (wsData.groups || []).filter((g) => {
        const key = wsStatusOf(g).key;
        return key === "done" || key === "cancelled";
    });
}

async function wsToggleReopen(gid) {
    try {
        const res = await apiWsToggleReopen(gid);
        if (res.wanted) wsReopenWantedSet.add(gid);
        else wsReopenWantedSet.delete(gid);
        const g = wsData.groups.find((x) => x.id === gid);
        if (g) g.reopenWants = res.reopenWants;
        wsRenderArchivedSection();
        if (document.getElementById("modalWsWanted")?.style.display === "flex") wsRenderWantedList();
    } catch (err) {
        alert(err.message || "操作失败");
    }
}

function wsRenderArchivedSection() {
    const wrap = document.getElementById("wsArchivedSection");
    if (!wrap) return;
    const groups = wsArchivedGroups();
    if (!groups.length) {
        wrap.innerHTML = "";
        wrap.style.display = "none";
        return;
    }
    wrap.style.display = "block";

    let html = '<div class="ws-archived-head"><b>已下架</b><span class="ws-rank-meta">' + groups.length + ' 个团 · 还能点「想要重开」</span></div>';
    html += groups.map((g) => {
        const prods = (wsData.products || []).filter(
            (p) => p.groupId === g.id && p.status !== "offline" && p.status !== "pending"
        );
        const totalWant = prods.reduce((s, p) => s + (p.wantCount || 0), 0);
        const mine = wsReopenWantedSet.has(g.id);
        const rows = prods.map((p) =>
            '<div class="ws-leader-product-row" onclick="wsOpenProduct(\'' + p.id + '\')">' +
            "<span>" + wsEscape(p.name) + "</span><span>想要 " + wsProductWantCount(p) + "</span></div>"
        ).join("");
        return '<div class="ws-archived-card">' +
            '<div class="ws-list-row"><span style="font-weight:700;">' + wsEscape(g.name) + "</span><span>" + wsStatusBadgeHtml(g) + "</span></div>" +
            '<div class="ws-rank-meta">第 ' + g.round + " 轮 · 当时 " + totalWant + " 人想要 · " + prods.length + " 个制品</div>" +
            '<div class="ws-leader-actions">' +
            '<button class="' + (mine ? "btn-ui-secondary" : "btn-ui-primary") + ' ws-mini-btn" onclick="wsToggleReopen(\'' + g.id + '\')">' +
            (mine ? "✓ 已想要重开" : "想要重开") + "（" + (g.reopenWants || 0) + "）</button>" +
            "</div>" +
            (rows ? '<details class="ws-archived-more"><summary>看看这团有什么</summary>' + rows + "</details>" : "") +
            "</div>";
    }).join("");
    wrap.innerHTML = html;
}

function wsSelectCat(major, minor) {
    wsFilterMajor = major || "";
    wsFilterMinor = minor || "";
    wsRenderCategoryTree();
    wsRenderProductGrid();
    /* 手机端点完大类，内容从顶部开始看 */
    if (wsIsMobileWs() && window.scrollY > 0) {
        window.scrollTo({ top: 0, behavior: "smooth" });
    }
}

function wsToggleCatMajor(catId) {
    const cat = wsData.categories.find((c) => c.id === catId);
    if (!cat) return;
    const subs = cat.subs || [];
    if (!subs.length) {
        wsSelectCat(cat.name, "");
        return;
    }
    wsCatExpanded[catId] = !wsCatExpanded[catId];
    wsRenderCategoryTree();
}

/* ========== 手机端：左侧大类竖栏 + 右边小类横排 ========== */
function wsIsMobileWs() {
    return window.matchMedia("(max-width: 768px)").matches;
}

/* 老的抽屉函数留着：别的地方可能还在调，元素没了就什么也不做 */
function wsOpenDrawer() {
    const side = document.getElementById("wsCatSide");
    if (side) side.classList.add("ws-open");
}

function wsCloseDrawer() {
    const side = document.getElementById("wsCatSide");
    if (side) side.classList.remove("ws-open");
    document.body.style.overflow = "";
}

/* 大类选完之后，右边顶上横排它的小类 */
function wsRenderSubCatBar() {
    const bar = document.getElementById("wsSubCatBar");
    if (!bar) return;
    const cat = (wsData.categories || []).find((c) => c.name === wsFilterMajor);
    const subs = (cat && cat.subs) || [];
    if (!wsFilterMajor || !subs.length) {
        bar.innerHTML = "";
        return;
    }
    let html = `<button type="button" class="ws-subchip ${!wsFilterMinor ? "active" : ""}" onclick="wsSelectCat('${wsFilterMajor}','')">全部</button>`;
    subs.forEach((sub) => {
        html += `<button type="button" class="ws-subchip ${wsFilterMinor === sub ? "active" : ""}" onclick="wsSelectCat('${wsFilterMajor}','${sub}')">${wsEscape(sub)}</button>`;
    });
    bar.innerHTML = html;
}

function wsRenderCategoryTree() {
    const wrap = document.getElementById("wsCatTree");
    if (!wrap) return;

    const mobile = wsIsMobileWs();
    let html = `<div class="ws-cat-item ${!wsFilterMajor && !wsFilterMinor ? "active" : ""}" onclick="wsSelectCat('','')">全部</div>`;
    (wsData.categories || []).forEach((cat) => {
        const subs = cat.subs || [];
        if (mobile) {
            /* 手机端只列大类，小类挪到右边横排，竖栏不展开 */
            const active = wsFilterMajor === cat.name;
            html += `<div class="ws-cat-major ${active ? "active" : ""}" onclick="wsSelectCat('${cat.name}','')"><span>${wsEscape(cat.name)}</span></div>`;
            return;
        }
        const expanded = !!wsCatExpanded[cat.id];
        const majorActive = wsFilterMajor === cat.name && !wsFilterMinor;
        html += `<div class="ws-cat-major ${majorActive ? "active" : ""}" onclick="wsToggleCatMajor('${cat.id}')">
            <span>${wsEscape(cat.name)}</span>
            ${subs.length ? `<span class="ws-cat-arrow ${expanded ? "open" : ""}">▼</span>` : ""}
        </div>`;
        if (subs.length && expanded) {
            html += `<div class="ws-cat-subs">`;
            html += `<div class="ws-cat-sub ${wsFilterMajor === cat.name && !wsFilterMinor ? "active" : ""}" onclick="event.stopPropagation();wsSelectCat('${wsEscape(cat.name)}','')">全部${wsEscape(cat.name)}</div>`;
            subs.forEach((sub) => {
                const subActive = wsFilterMajor === cat.name && wsFilterMinor === sub;
                html += `<div class="ws-cat-sub ${subActive ? "active" : ""}" onclick="event.stopPropagation();wsSelectCat('${wsEscape(cat.name)}','${wsEscape(sub)}')">${wsEscape(sub)}</div>`;
            });
            html += `</div>`;
        }
    });
    wrap.innerHTML = html;
    wsRenderSubCatBar();
}

/* 横竖屏切换、拖窗口改宽度时，分类要按新的形态重画一次 */
let wsResizeTimer = null;
window.addEventListener("resize", () => {
    clearTimeout(wsResizeTimer);
    wsResizeTimer = setTimeout(() => {
        if (document.getElementById("wsCatTree")) wsRenderCategoryTree();
    }, 200);
});

/* ========== 制品详情 ========== */
function wsOpenProduct(id) {
    const p = wsData.products.find((x) => x.id === id);
    if (!p) return;
    wsCurrentProductId = id;
    const g = wsData.groups.find((x) => x.id === p.groupId);
    document.getElementById("wsDetailTitle").textContent = p.name;
    document.getElementById("wsDetailImg").src = p.image || "";
    document.getElementById("wsDetailDesc").textContent = p.desc || "暂无介绍";
    const priceNum = wsPriceText(p.price);
    document.getElementById("wsDetailPrice").innerHTML = priceNum
        ? `¥${wsEscape(priceNum)}`
        : `<span class="ws-price-empty">价格待补</span>`;
    const codeHint = wsCanSeeProductCode() && p.code ? ` · 编号 ${p.code}` : "";
    const st = wsStatusOf(g);
    const remain = wsGroupRemainDays(g);
    const phaseDays = g ? wsPhaseDays(g, g.status) : 0;
    const base = g ? g.statusChangedAt || g.startAt || Date.now() : Date.now();
    const passed = phaseDays > 0 ? Math.min(phaseDays, Math.max(0, Math.ceil((Date.now() - base) / WS_DAY))) : 0;
    let metaHtml = "";
    if (g) {
        const phaseLine = st.next
            ? `${st.label} 第 ${passed} / ${phaseDays} 天` + (remain === null ? "" : ` · 还剩 ${remain} 天进${WS_STATUS[st.next].label}`)
            : st.label;
        metaHtml =
            `<div class="ws-detail-status">${wsStatusBadgeHtml(g)}</div>` +
            `<div class="ws-detail-phase">${wsEscape(phaseLine)}${g.round > 1 ? " · 第 " + g.round + " 轮" : ""}</div>`;
    }
    document.getElementById("wsDetailGroup").innerHTML =
        (g ? "所属团：" + wsEscape(g.name) : "") + codeHint + metaHtml;
    const wanted = wsWantedSet.has(p.id);
    document.getElementById("wsDetailWantBtn").textContent = `${wanted ? "💖" : "🤍"} 想要 (${wsProductWantCount(p)})`;

    const qaBlock = document.getElementById("wsDetailQaBlock");
    const contactBlock = document.getElementById("wsDetailContact");
    contactBlock.style.display = "none";
    contactBlock.innerHTML = "";
    if (p.hasQuestion) {
        qaBlock.style.display = "block";
        document.getElementById("wsDetailQuestion").textContent = p.question || "";
        document.getElementById("wsDetailAnswerInp").value = "";
        document.getElementById("wsDetailAnswerErr").textContent = "";
    } else {
        qaBlock.style.display = "none";
        wsShowContact(p);
    }

    const related = wsData.products.filter((x) => x.groupId === p.groupId && x.id !== p.id && x.status !== "offline");
    document.getElementById("wsDetailRelated").innerHTML = related.length
        ? `<b>同团制品</b><div class="ws-related-row">${related.map((r) =>
            `<div class="ws-related-item" onclick="wsOpenProduct('${r.id}')"><img src="${r.image || ""}"><div>${wsEscape(r.name)}</div></div>`
        ).join("")}</div>`
        : "";

    document.getElementById("modalWsProduct").style.display = "flex";
}

function wsShowContact(p) {
    const block = document.getElementById("wsDetailContact");
    block.style.display = "block";
    if (p.contactImage) {
        block.innerHTML = `<b>联系方式</b><br><img src="${p.contactImage}" style="max-width:100%;margin-top:8px;border-radius:8px;">`;
    } else {
        block.innerHTML = `<p style="color:#999;font-size:12px;">团长未上传联系二维码</p>`;
    }
}

function wsCheckDetailAnswer() {
    const p = wsData.products.find((x) => x.id === wsCurrentProductId);
    if (!p || !p.hasQuestion) return;
    const ans = document.getElementById("wsDetailAnswerInp").value.trim();
    const err = document.getElementById("wsDetailAnswerErr");
    if (ans !== (p.answer || "").trim()) {
        err.textContent = "答案不正确，请重试";
        return;
    }
    err.textContent = "";
    wsShowContact(p);
}

async function wsToggleWant() {
    const p = wsData.products.find((x) => x.id === wsCurrentProductId);
    if (!p || !wsUser) return alert("请先登录");
    const btn = document.getElementById("wsDetailWantBtn");
    if (btn) { btn.disabled = true; }
    try {
        const res = await apiToggleWant(p.id);
        p.wantCount = res.wantCount;
        if (res.wanted) wsWantedSet.add(p.id);
        else wsWantedSet.delete(p.id);
        const icon = res.wanted ? "💖" : "🤍";
        if (btn) btn.textContent = `${icon} 想要 (${wsProductWantCount(p)})`;
        wsSaveCache();
        wsRenderCarousel();
        wsRenderProductGrid();
    } catch (err) {
        alert(err.message || "操作失败，请重试");
    } finally {
        if (btn) btn.disabled = false;
    }
}

/* ========== 团长申请 ========== */
function wsAppIsMine(a) {
    if (!wsUser) return false;
    return (wsUser.uid && a.uid === wsUser.uid) || a.user === wsUser.name;
}

function wsRenderLeaderApplyStatus() {
    const box = document.getElementById("wsLeaderApplyStatus");
    if (!box) return;
    wsSyncFromMain();
    if (wsIsLeader()) {
        box.innerHTML = `<div class="ws-apply-status ws-apply-status--ok">✅ 您已是团长，可使用「我要上架」发布商品。商品编号仅您与管理员可见。</div>`;
        return;
    }
    const mine = (wsData.applications || []).filter(wsAppIsMine);
    const pending = mine.find((a) => a.status === "pending");
    const approved = mine.find((a) => a.status === "approved");
    if (pending) {
        box.innerHTML = `<div class="ws-apply-status ws-apply-status--pending">⏳ 您已提交团长申请（${wsFormatDate(pending.ts)}），请等待管理员在「管理后台」审核。</div>`;
        return;
    }
    if (approved) {
        box.innerHTML = `<div class="ws-apply-status ws-apply-status--ok">✅ 申请已通过。去「团长后台」点「+ 开新团」建个团，就能上架了。</div>`;
        return;
    }
    box.innerHTML = `<div class="ws-apply-status">填写说明后提交 → 管理员审核 → 开通团长 → 自己点「+ 开新团」→ 即可「我要上架」。</div>`;
}

/** 团长申请投递邮箱。拆成两段拼，免得被爬虫从 js 里直接扫出完整地址 */
const WS_APPLY_MAILBOX = { user: "pipimiya", domain: "coze.email" };
function wsApplyAddress() {
    return WS_APPLY_MAILBOX.user + "@" + WS_APPLY_MAILBOX.domain;
}

function wsOpenLeaderApply() {
    wsSyncFromMain();
    if (!wsUser) return alert("请先登录");
    const doc = document.getElementById("wsApplyDoc");
    const email = document.getElementById("wsApplyEmail");
    const note = document.getElementById("wsApplyNote");
    const modal = document.getElementById("modalWsLeaderApply");
    if (!doc || !email || !note || !modal) return;

    // 说明文档还没做，没配地址就先藏起来，别给个点开是空白的死链
    if (wsData.applyDocUrl) {
        doc.href = wsData.applyDocUrl;
        doc.style.display = "block";
    } else {
        doc.style.display = "none";
    }

    // 作品集走邮件：主题带上站内用户名，不然收到信也对不上是谁
    const addr = wsData.applyEmail || wsApplyAddress();
    const subject = encodeURIComponent("团长申请 - " + (wsUser.name || ""));
    const body = encodeURIComponent(
        "站内用户名：" + (wsUser.name || "") + "\n想开的团：\n作品集：见附件（PDF / Word，10MB 以内）\n"
    );
    email.innerHTML =
        '作品集请发到 <a href="mailto:' + addr + "?subject=" + subject + "&body=" + body +
        '" style="color:#2e7d32;font-weight:700;word-break:break-all;">' + addr + "</a>" +
        '<br><span style="color:#888;font-size:12px;">点邮箱会自动带上主题和用户名；附件用 PDF 或 Word，10MB 以内</span>';
    note.value = "";
    wsRenderLeaderApplyStatus();
    modal.style.display = "flex";
}

async function wsSubmitLeaderApply() {
    const noteEl = document.getElementById("wsApplyNote");
    const note = noteEl.value.trim();
    if (!note) return alert("请填写申请说明（含拟开团名等）");
    try {
        await apiApplyLeader({ note });
        alert("申请已提交，请等待管理员审核");
        closeM("modalWsLeaderApply");
        await wsRefresh();
        wsRenderLeaderApplyStatus();
    } catch (err) {
        alert(err.message || "提交失败，请重试");
    }
}

/* ========== 上架流程 ========== */
function wsOpenListModal(presetGroupId) {
    if (!wsIsLeader()) return alert("您还不是团长");
    const groups = wsLeaderGroups().filter((g) => g.active !== false);
    if (!groups.length) {
        // 团长本来就能自己建团，这里再让人去找管理员就绕远了
        if (confirm("你还没有团。现在建一个？建好就能上架商品了。")) wsLeaderNewGroup();
        return;
    }
    // 日期填错的团（结束早于今天 / 还没到开始）后端会直接拒，提前拦住并告诉他去哪改
    const wsNow = Date.now();
    const usable = groups.filter((g) => (!g.startAt || wsNow >= g.startAt) && (!g.endAt || wsNow <= g.endAt));
    if (!usable.length) {
        const bad = groups[0];
        return alert(
            "「" + bad.name + "」现在不在开团期间\n\n开始：" + wsFormatDate(bad.startAt) + "\n截止：" + wsFormatDate(bad.endAt) +
            "\n\n去「团长后台」点「改日期」调一下，或者开个新团。"
        );
    }
    wsListDraft = { step: 1, image: "", contactImage: "", qaConfirmed: false };
    const tagInputEl = document.getElementById("wsListGroupTag");
    if (tagInputEl) tagInputEl.value = "";
    document.getElementById("wsListStep1").classList.add("active");
    document.getElementById("wsListStep2").classList.remove("active");
    document.querySelectorAll(".ws-field-error").forEach((el) => el.classList.remove("ws-field-error"));
    document.querySelectorAll(".ws-error-msg").forEach((el) => (el.textContent = ""));

    const gSel = document.getElementById("wsListGroup");
    gSel.innerHTML = usable.map((g) => `<option value="${g.id}">${wsEscape(g.name)}</option>`).join("");
    if (presetGroupId && usable.some((g) => g.id === presetGroupId)) gSel.value = presetGroupId;
    wsOnListGroupChange();

    const majorSel = document.getElementById("wsListMajor");
    majorSel.innerHTML = wsData.categories.map((c) => `<option value="${wsEscape(c.name)}">${wsEscape(c.name)}</option>`).join("");
    wsOnListMajorChange();

    document.getElementById("wsListName").value = "";
    const priceEl = document.getElementById("wsListPrice");
    if (priceEl) priceEl.value = "";
    document.getElementById("wsListDesc").value = "";
    document.getElementById("wsListHasQa").checked = false;
    document.getElementById("wsListQuestion").value = "";
    document.getElementById("wsListAnswer").value = "";
    document.getElementById("wsListQaBlock").style.display = "none";
    document.getElementById("wsListQaConfirmRow").style.display = "none";
    document.getElementById("modalWsList").style.display = "flex";
}

function wsOnListGroupChange() {
    const gid = document.getElementById("wsListGroup").value;
    const g = wsData.groups.find((x) => x.id === gid);
    const hint = document.getElementById("wsListExpireHint");
    const tagWrap = document.getElementById("wsListGroupTagWrap");
    const tagInput = document.getElementById("wsListGroupTag");
    const tagHint = document.getElementById("wsListGroupTagHint");
    if (!g) {
        if (hint) hint.textContent = "";
        if (tagWrap) tagWrap.style.display = "none";
        return;
    }
    const mine = wsData.products.filter((p) => p.groupId === gid && p.status !== "offline");
    const count = mine.length;
    hint.innerHTML = `已识别团名：<b>${wsEscape(g.name)}</b><br>上架截止：${wsFormatDate(g.endAt)}<br>本团已上架 ${count} / ${g.maxProducts || "∞"} 个制品`;

    // 团内制品超过 2 个就要分组：第 3 个起必须填
    const needTag = count >= 2;
    if (tagWrap) tagWrap.style.display = needTag ? "block" : "none";
    if (tagInput) tagInput.value = needTag ? tagInput.value : "";
    if (tagHint) {
        if (!needTag) {
            tagHint.textContent = "";
        } else {
            const used = Array.from(new Set(mine.map((p) => p.groupTag).filter(Boolean)));
            tagHint.textContent = used.length ? "已有分组：" + used.join(" / ") + "（也可以填新的）" : "本团制品已超过 2 个，必须分组。";
        }
    }
}

function wsOnListMajorChange() {
    const major = document.getElementById("wsListMajor").value;
    const cat = wsData.categories.find((c) => c.name === major);
    const minorSel = document.getElementById("wsListMinor");
    minorSel.innerHTML = (cat?.subs || []).map((s) => `<option value="${wsEscape(s)}">${wsEscape(s)}</option>`).join("");
}

function wsToggleListQa() {
    const on = document.getElementById("wsListHasQa").checked;
    document.getElementById("wsListQaBlock").style.display = on ? "block" : "none";
    document.getElementById("wsListQaConfirmRow").style.display = on ? "block" : "none";
    wsListDraft.qaConfirmed = false;
}

function wsConfirmQa() {
    const q = document.getElementById("wsListQuestion").value.trim();
    const a = document.getElementById("wsListAnswer").value.trim();
    if (!q || !a) return alert("请先填写问题与答案");
    wsListDraft.qaConfirmed = true;
    alert("问题与答案已确认");
}

function wsListNextStep() {
    const errs = [];
    const setErr = (id, msg) => {
        const el = document.getElementById(id);
        if (el) el.classList.add("ws-field-error");
        errs.push(msg);
    };
    document.querySelectorAll("#wsListStep1 .ws-field-error").forEach((e) => e.classList.remove("ws-field-error"));

    const gid = document.getElementById("wsListGroup").value;
    const name = document.getElementById("wsListName").value.trim();
    const g = wsData.groups.find((x) => x.id === gid);
    const tagWrap = document.getElementById("wsListGroupTagWrap");
    const needTag = !!tagWrap && tagWrap.style.display !== "none";
    const groupTag = needTag ? document.getElementById("wsListGroupTag").value.trim() : "";
    if (!name) setErr("wsListName", "制品名");
    const priceVal = (document.getElementById("wsListPrice") || {}).value || "";
    if (!String(priceVal).trim() || Number(priceVal) < 0 || Number.isNaN(Number(priceVal))) {
        setErr("wsListPrice", "预估单价");
    }
    if (needTag && !groupTag) setErr("wsListGroupTag", "制品分组");
    if (!wsListDraft.image) setErr("wsListImageWrap", "制品图片");
    if (!gid) errs.push("团名");

    const count = wsData.products.filter((p) => p.groupId === gid && p.status !== "offline").length;
    if (g?.maxProducts && count >= g.maxProducts) {
        alert(`该团最多上架 ${g.maxProducts} 个制品，已达上限`);
        return;
    }

    if (errs.length) {
        alert("请完成标红项：" + [...new Set(errs)].join("、"));
        return;
    }

    document.getElementById("wsListStep1").classList.remove("active");
    document.getElementById("wsListStep2").classList.add("active");
}

function wsListPrevStep() {
    document.getElementById("wsListStep2").classList.remove("active");
    document.getElementById("wsListStep1").classList.add("active");
}

async function wsSubmitList() {
    const errs = [];
    const hasQa = document.getElementById("wsListHasQa").checked;
    if (!wsListDraft.contactImage) errs.push("联系方式图片");
    if (hasQa) {
        if (!document.getElementById("wsListQuestion").value.trim()) errs.push("问题");
        if (!document.getElementById("wsListAnswer").value.trim()) errs.push("答案");
        if (!wsListDraft.qaConfirmed) errs.push("确认问题与答案（需点击确定）");
    }
    if (errs.length) {
        alert("未完成项（请检查标红）：\n" + errs.join("\n"));
        return;
    }

    const gid = document.getElementById("wsListGroup").value;
    const tagWrap = document.getElementById("wsListGroupTagWrap");
    const needTag = !!tagWrap && tagWrap.style.display !== "none";
    const payload = {
        groupId: gid,
        groupTag: needTag ? document.getElementById("wsListGroupTag").value.trim() : "",
        name: document.getElementById("wsListName").value.trim(),
        price: String((document.getElementById("wsListPrice") || {}).value || "").trim(),
        desc: document.getElementById("wsListDesc").value.trim(),
        majorCat: document.getElementById("wsListMajor").value,
        minorCat: document.getElementById("wsListMinor").value,
        image: wsListDraft.image,
        contactImage: wsListDraft.contactImage,
        hasQuestion: hasQa,
        question: hasQa ? document.getElementById("wsListQuestion").value.trim() : "",
        answer: hasQa ? document.getElementById("wsListAnswer").value.trim() : ""
    };

    try {
        const res = await apiCreateProduct(payload);
        const code = res?.product?.code || "";
        if (wsIsAdmin) {
            alert(`上架成功！\n商品编号：${code}`);
        } else {
            alert(`提交成功！\n商品编号：${code}\n\n制品已提交审核，管理员审核通过后将自动上架。`);
        }
        closeM("modalWsList");
        await wsRefresh();
    } catch (err) {
        alert(err.message || "提交失败，请重试");
    }
}

/* ========== 管理后台 ========== */
async function wsOpenAdmin() {
    wsSyncFromMain();
    wsUpdateToolbar();
    if (!wsIsAdmin) return alert("仅管理员可进入管理后台");
    // 先拉一次数据，拿到 adminPerms 再判断有没有任何小作坊权限
    try {
        await wsRefresh();
    } catch (err) {
        console.warn("管理后台数据加载失败:", err);
    }
    wsUpdateToolbar();
    if (!wsHasAnyWorkshopPerm()) {
        return alert("你没有任何小作坊管理权限，请联系超级管理员分配");
    }
    // 作坊自己那套弹窗管不动几十个团长（没搜索、没筛选、看不到旗下制品），
    // 统一交给主站管理后台的「团长管理」页。这里只负责把父页面叫起来。
    if (window.parent && window.parent !== window) {
        try {
            window.parent.postMessage({ type: "mimi:openAdmin", tab: "workshop_leaders" }, "*");
            return;
        } catch (e) {
            console.warn("跳主站后台失败，退回内嵌后台", e);
        }
    }
    const modal = document.getElementById("modalWsAdmin");
    if (!modal) return;
    modal.style.display = "flex";
    wsRenderAdmin();
}

/** 按权限隐藏管理后台区块（后端仍会二次校验） */
function wsApplyAdminPerms() {
    const nodes = document.querySelectorAll("#modalWsAdmin [data-ws-perm]");
    for (let i = 0; i < nodes.length; i++) {
        const perm = nodes[i].getAttribute("data-ws-perm");
        nodes[i].style.display = wsHasPerm(perm) ? "" : "none";
    }
}

function wsRenderAdmin() {
    wsApplyAdminPerms();
    const apps = document.getElementById("wsAdminApps");
    apps.innerHTML = (wsData.applications || []).filter((a) => a.status === "pending").map((a) =>
        `<div class="ws-list-row"><span>${wsEscape(a.user)}：${wsEscape(a.note)}</span>
        <button class="btn-ui-secondary" onclick="wsApproveLeader('${a.id}')">批准为团长</button></div>`
    ).join("") || "<div style='color:#999;'>暂无待审核申请</div>";

    const leaders = document.getElementById("wsAdminLeaders");
    leaders.innerHTML = wsData.leaders.map((l) =>
        `<div class="ws-list-row"><span>${wsEscape(l.user)} · 到期 ${wsFormatDate(l.expiresAt)} · 团 ${(l.groupIds||[]).length}/2</span>
        <button class="btn-ui-tag-del" onclick="wsRevokeLeader('${l.uid || l.user}')">取消资格</button></div>`
    ).join("") || "<div style='color:#999;'>暂无团长</div>";

    const groups = document.getElementById("wsAdminGroups");
    groups.innerHTML = wsData.groups.map((g) => {
        const cyc = WS_CYCLES[g.cycle] || WS_CYCLES.standard;
        const remain = wsGroupRemainDays(g);
        const remainText = remain === null ? "" : " · 当前阶段还剩 " + remain + " 天";
        const statusBtns = WS_STATUS_FLOW.filter((s) => s !== g.status)
            .map((s) => `<button class="btn-ui-secondary ws-mini-btn" onclick="wsAdminChangeStatus('${g.id}','${s}')">${WS_STATUS[s].label}</button>`)
            .join("");
        const cycleBtns = Object.keys(WS_CYCLES)
            .map((k) => `<button class="btn-ui-secondary ws-mini-btn${g.cycle === k ? " on" : ""}" onclick="wsAdminSetCycle('${g.id}','${k}')">${g.cycle === k ? "✓ " : ""}${WS_CYCLES[k].label}</button>`)
            .join("");
        const tagBtns = Object.keys(WS_TAGS).filter((k) => !WS_TAGS[k].auto)
            .map((k) => {
                const on = (g.tags || []).includes(k);
                return `<button class="btn-ui-secondary ws-mini-btn${on ? " on" : ""}" onclick="wsAdminToggleTag('${g.id}','${k}')">${on ? "✓ " : ""}${WS_TAGS[k].label}</button>`;
            })
            .join("");
        return `<div class="ws-admin-group-card">
            <div class="ws-list-row">
                <span><b>${wsEscape(g.name)}</b> · 团长 <a href="javascript:void(0)" onclick="wsOpenProfile('${wsEscape(g.leaderUser)}')" style="color:inherit;">${wsEscape(g.leaderUser)}</a></span>
                <span>${wsStatusBadgeHtml(g)}</span>
            </div>
            <div class="ws-admin-hint">${wsFormatDate(g.startAt)} ~ ${wsFormatDate(g.endAt)} · 上限 ${g.maxProducts} 个 · ${cyc.label}（${cyc.total}天）· 第 ${g.round} 轮${remainText}</div>
            <div class="ws-leader-actions">${statusBtns}</div>
            <div class="ws-leader-actions">${cycleBtns}</div>
            <div class="ws-leader-actions">${tagBtns}</div>
            <div class="ws-leader-actions">
                <button class="btn-ui-primary ws-mini-btn" onclick="wsAdminNextRound('${g.id}')">开下一轮</button>
                <button class="btn-ui-tag-del ws-mini-btn" onclick="wsAdminCancelGroup('${g.id}')">标记流团</button>
                <button class="btn-ui-secondary ws-mini-btn" onclick="wsToggleGroup('${g.id}')">${g.active ? "停用" : "启用"}</button>
            </div>
        </div>`;
    }).join("") || "<div style='color:#999;'>暂无团</div>";

    // 待审核制品
    const pendingEl = document.getElementById("wsAdminPendingProducts");
    if (pendingEl) {
        const pendingProducts = wsData.products.filter((p) => p.status === "pending");
        if (!pendingProducts.length) {
            pendingEl.innerHTML = "<div style='color:#999;'>暂无待审核制品</div>";
        } else {
            pendingEl.innerHTML = pendingProducts.map((p) => {
                const g = wsData.groups.find((x) => x.id === p.groupId);
                return `<div class="ws-list-row ws-pending-row">
                    <div class="ws-pending-info">
                        <img class="ws-pending-img" src="${p.image || ""}" alt="">
                        <div class="ws-pending-details">
                            <b>${wsEscape(p.name)}</b>
                            ${wsPriceText(p.price) ? `<span class="ws-price-cell" style="margin-left:8px;">¥${wsEscape(wsPriceText(p.price))}</span>` : `<span style="margin-left:8px;color:#c98a00;font-size:12px;">价格未填</span>`}
                            <div>分类：${wsEscape(wsCatText(p))}</div>
                            <div>团长：${wsEscape(p.leaderUser || "—")} · 团：${wsEscape(g?.name || "—")}</div>
                            <div class="ws-pending-desc">${wsEscape(p.desc || "暂无描述")}</div>
                        </div>
                    </div>
                    <div class="ws-pending-actions">
                        <button class="btn-ui-primary" onclick="wsApproveProduct('${p.id}')">✓ 通过上架</button>
                        <button class="btn-ui-tag-del" onclick="wsRejectProduct('${p.id}')">✗ 驳回</button>
                    </div>
                </div>`;
            }).join("");
        }
    }

    wsRenderAdminProducts();

    const cats = document.getElementById("wsAdminCats");
    if (cats) {
        cats.innerHTML =
            (wsData.categories || [])
                .map((c) => {
                    const chips = (c.subs || [])
                        .map(
                            (s, i) =>
                                `<span class="ws-cat-chip">${wsEscape(s)}<b class="ws-cat-chip-x" role="button" aria-label="删除小类" onclick="wsRemoveCatSubAt('${c.id}',${i})">×</b></span>`
                        )
                        .join("");
                    return `<div class="ws-admin-cat-row">
                        <div class="ws-admin-cat-head">
                            <b>${wsEscape(c.name)}</b>
                            <button class="btn-ui-tag-del" onclick="wsRemoveCategory('${c.id}')">删除大类</button>
                        </div>
                        <div class="ws-admin-cat-chips">${chips || '<span class="ws-admin-hint">还没有小类</span>'}</div>
                        <div class="ws-admin-cat-add">
                            <input class="ws-cat-add-input" id="wsCatAdd_${c.id}" placeholder="加小类，如 20cm娃（多个用逗号）">
                            <button type="button" class="btn-ui-secondary" onclick="wsAddSubToCat('${c.id}')">加入</button>
                        </div>
                    </div>`;
                })
                .join("") || '<p class="ws-admin-hint">还没有分类，先新建一个大分类。</p>';
    }

    wsRenderAdminCarousel();
}

function wsSetCarouselCustomCount(count) {
    if (!wsIsAdmin) return;
    wsEnsureCarouselConfig();
    const cfg = wsData.carouselConfig;
    cfg.customCount = Math.max(0, Math.min(WS_CAROUSEL_MAX, count));
    cfg.customIds = (cfg.customIds || []).slice(0, cfg.customCount);
    wsRenderAdminCarousel();
    wsRenderCarousel();
    wsPersistCarousel();
}

/** 把本地轮播配置持久化到后端（失败回滚提示） */
async function wsPersistCarousel() {
    try {
        wsEnsureCarouselConfig();
        await apiWsSaveCarousel({
            customCount: wsData.carouselConfig.customCount,
            customIds: wsData.carouselConfig.customIds,
            banners: wsData.carouselConfig.banners || {}
        });
        wsSaveCache();
    } catch (err) {
        alert("轮播配置保存失败：" + (err.message || "请重试"));
        try { await wsBootstrap(); wsRenderAdminCarousel(); wsRenderCarousel(); } catch (e) { /* ignore */ }
    }
}

function wsRenderAdminCarousel() {
    wsEnsureCarouselConfig();
    const cfg = wsData.carouselConfig;
    const customCount = cfg.customCount || 0;
    const wantSlots = WS_CAROUSEL_MAX - customCount;
    const ids = cfg.customIds || [];
    const vis = wsVisibleProducts();

    const countSel = document.getElementById("wsAdminCarouselCustomCount");
    if (countSel) countSel.value = String(customCount);

    const wantLabel = document.getElementById("wsAdminCarouselWantCountLabel");
    if (wantLabel) {
        wantLabel.textContent =
            wantSlots > 0 ? `想要榜：${wantSlots} 个（自动）` : "（全部为自定义，无想要榜位）";
    }

    const customPanel = document.getElementById("wsAdminCarouselCustom");
    const wantPanel = document.getElementById("wsAdminCarouselWant");
    const addRow = document.getElementById("wsAdminCarouselAddRow");
    if (customPanel) customPanel.style.display = customCount > 0 ? "block" : "none";
    if (wantPanel) wantPanel.style.display = wantSlots > 0 ? "block" : "none";
    if (addRow) addRow.style.display = customCount > 0 ? "flex" : "none";

    const listEl = document.getElementById("wsAdminCarouselList");
    if (listEl) {
        if (customCount === 0) {
            listEl.innerHTML = `<div class="ws-admin-carousel-empty">将「自定义数量」设为 1～5 后可添加</div>`;
        } else if (!ids.length) {
            listEl.innerHTML = `<div class="ws-admin-carousel-empty">请添加自定义商品（0/${customCount}）</div>`;
        } else {
            listEl.innerHTML = ids.map((pid, idx) => {
                const p = wsData.products.find((x) => x.id === pid);
                const name = p ? wsEscape(p.name) : "（已下架）";
                const warn = p && !vis.find((v) => v.id === pid) ? " · 未在售" : "";
                const codeLabel = p?.code ? ` · ${wsEscape(p.code)}` : "";
                return `<div class="ws-admin-carousel-slot">
                    <span class="ws-admin-carousel-idx">${idx + 1}</span>
                    <span class="ws-admin-carousel-name">${name}${codeLabel}${warn}</span>
                    <span class="ws-admin-carousel-slot-actions">
                        <button type="button" class="btn-ui-secondary" ${idx === 0 ? "disabled" : ""} onclick="wsAdminCarouselMove('${pid}',-1)">↑</button>
                        <button type="button" class="btn-ui-secondary" ${idx >= ids.length - 1 ? "disabled" : ""} onclick="wsAdminCarouselMove('${pid}',1)">↓</button>
                        <button type="button" class="btn-ui-secondary" onclick="wsAdminCarouselSetBanner('${pid}')">推荐大图</button>
                        <button type="button" class="btn-ui-tag-del" onclick="wsAdminCarouselRemove('${pid}')">移除</button>
                    </span>
                </div>`;
            }).join("");
        }
    }

    const pick = document.getElementById("wsAdminCarouselPick");
    if (pick) {
        const options = vis
            .filter((p) => !ids.includes(p.id))
            .map((p) => `<option value="${p.id}">${wsEscape(p.code || "")} ${wsEscape(p.name)}（想要 ${wsProductWantCount(p)}）</option>`)
            .join("");
        pick.innerHTML =
            `<option value="">选择商品添加（${ids.length}/${customCount}）</option>` + options;
        pick.disabled = customCount === 0 || ids.length >= customCount;
    }

    const preview = document.getElementById("wsAdminCarouselWantPreview");
    if (preview) {
        if (wantSlots <= 0) {
            preview.innerHTML = `<div class="ws-admin-carousel-empty">当前无想要榜位</div>`;
        } else {
        const top = wsWantRankProducts(ids, wantSlots);
        preview.innerHTML = top.length
            ? top.map((p, i) =>
                `<div class="ws-admin-carousel-slot"><span class="ws-admin-carousel-idx">${customCount + i + 1}</span>
                <span class="ws-admin-carousel-name">${wsEscape(p.code || "")} ${wsEscape(p.name)}</span>
                <span class="ws-admin-carousel-want">想要 ${wsProductWantCount(p)}</span></div>`
            ).join("")
            : `<div class="ws-admin-carousel-empty">暂无在售商品或想要数据</div>`;
        }
    }
}

function wsAdminCarouselAddProduct(pid, fromCode) {
    if (!wsIsAdmin || !pid) return false;
    wsEnsureCarouselConfig();
    const cfg = wsData.carouselConfig;
    if ((cfg.customCount || 0) === 0) {
        alert("请先将「自定义数量」设为 1 或以上");
        return false;
    }
    const ids = cfg.customIds;
    if (ids.includes(pid)) {
        alert("该商品已在自定义列表中");
        return false;
    }
    if (ids.length >= cfg.customCount) {
        alert(`自定义位已满（${cfg.customCount} 个），请移除后再添加或增加自定义数量`);
        return false;
    }
    ids.push(pid);
    wsRenderAdminCarousel();
    wsRenderCarousel();
    wsPersistCarousel();
    if (fromCode) {
        const inp = document.getElementById("wsAdminCarouselCodeInp");
        if (inp) inp.value = "";
    }
    return true;
}

function wsAdminCarouselAddByCode() {
    if (!wsIsAdmin) return;
    const inp = document.getElementById("wsAdminCarouselCodeInp");
    const raw = inp?.value?.trim();
    if (!raw) return alert("请输入商品编号，如 10001 或 WS-10001");
    const p = wsFindProductByCode(raw);
    if (!p) return alert("未找到该编号的商品，请确认已上架且编号正确");
    if (wsAdminCarouselAddProduct(p.id, true)) {
        alert(`已添加推荐：${p.code} ${p.name}`);
    }
}

function wsAdminCarouselAdd() {
    if (!wsIsAdmin) return;
    const pick = document.getElementById("wsAdminCarouselPick");
    const pid = pick?.value;
    if (!pid) return alert("请先选择商品");
    wsAdminCarouselAddProduct(pid, false);
}

function wsAdminCarouselRemove(pid) {
    if (!wsIsAdmin) return;
    wsEnsureCarouselConfig();
    wsData.carouselConfig.customIds = (wsData.carouselConfig.customIds || []).filter((id) => id !== pid);
    if (wsData.carouselConfig.banners && wsData.carouselConfig.banners[pid]) {
        delete wsData.carouselConfig.banners[pid];
    }
    wsRenderAdminCarousel();
    wsRenderCarousel();
    wsPersistCarousel();
}

function wsAdminCarouselMove(pid, delta) {
    if (!wsIsAdmin) return;
    wsEnsureCarouselConfig();
    const ids = wsData.carouselConfig.customIds || [];
    const i = ids.indexOf(pid);
    if (i < 0) return;
    const j = i + delta;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    wsRenderAdminCarousel();
    wsRenderCarousel();
    wsPersistCarousel();
}

function wsAdminCarouselSetBanner(pid) {
    if (!wsIsAdmin) return;
    wsEnsureCarouselConfig();
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = () => {
        if (!input.files?.[0]) return;
        apiUploadImage(input.files[0])
            .then((url) => {
                wsData.carouselConfig.banners = wsData.carouselConfig.banners || {};
                wsData.carouselConfig.banners[pid] = url;
                wsRenderAdminCarousel();
                wsRenderCarousel();
                wsPersistCarousel();
                alert("推荐大图已设置");
            })
            .catch((err) => {
                console.warn("图片上传失败，回退到本地:", err);
                const r = new FileReader();
                r.onload = (e) => {
                    wsData.carouselConfig.banners = wsData.carouselConfig.banners || {};
                    wsData.carouselConfig.banners[pid] = e.target.result;
                    wsRenderAdminCarousel();
                    wsRenderCarousel();
                    wsPersistCarousel();
                    alert("推荐大图已设置（图片上传接口不可用，本次使用内嵌存储）");
                };
                r.readAsDataURL(input.files[0]);
            });
    };
    input.click();
}

async function wsApproveLeader(appId) {
    const app = wsData.applications.find((a) => a.id === appId);
    if (!app) return;
    const days = parseInt(prompt("团长有效期（天）", "30"), 10) || 30;
    try {
        await apiWsReviewApplication(appId, "approve", days);
        alert(`已批准 ${app.user} 的团长资格（${days} 天）`);
        await wsRefresh();
        wsRenderAdmin();
    } catch (err) {
        alert(err.message || "操作失败");
    }
}

async function wsRevokeLeader(leaderUid) {
    if (!confirm("确定取消该团长资格？")) return;
    try {
        await apiWsLeaderGroupAction(leaderUid, "revoke");
        await wsRefresh();
        wsRenderAdmin();
        alert("已取消团长资格");
    } catch (err) {
        alert(err.message || "操作失败");
    }
}

function wsOnAdminCycleChange() {
    const el = document.getElementById("wsAdminGroupCycle");
    const box = document.getElementById("wsAdminCyclePreview");
    if (!el || !box) return;
    const cyc = WS_CYCLES[el.value] || WS_CYCLES.standard;
    const parts = WS_STATUS_FLOW.map((s) => WS_STATUS[s].label + " " + cyc.phases[s] + "天");
    box.textContent = "共 " + cyc.total + " 天：" + parts.join(" · ");
    const startEl = document.getElementById("wsAdminGroupStart");
    const endEl = document.getElementById("wsAdminGroupEnd");
    if (startEl && endEl && startEl.value) {
        const startAt = new Date(startEl.value + "T00:00:00").getTime();
        endEl.value = new Date(startAt + cyc.total * WS_DAY).toISOString().slice(0, 10);
    }
}

async function wsAdminAddGroup() {
    const leader = document.getElementById("wsAdminGroupLeader").value.trim();
    const name = document.getElementById("wsAdminGroupName").value.trim();
    const start = document.getElementById("wsAdminGroupStart").value;
    const endEl = document.getElementById("wsAdminGroupEnd");
    const end = endEl ? endEl.value : "";
    const cycleEl = document.getElementById("wsAdminGroupCycle");
    const cycle = cycleEl ? cycleEl.value : "standard";
    const max = parseInt(document.getElementById("wsAdminGroupMax").value, 10) || 5;
    if (!leader || !name || !start) return alert("请填写团长、团名、开始日期");
    const payload = {
        name,
        leaderUser: leader,
        startAt: new Date(start + "T00:00:00").getTime(),
        cycle,
        maxProducts: max
    };
    // 结束日期留空 → 后端按周期自动算
    if (end) payload.endAt = new Date(end + "T23:59:59").getTime();
    try {
        await apiWsCreateGroup(payload);
        document.getElementById("wsAdminGroupName").value = "";
        await wsRefresh();
        wsRenderAdmin();
        alert("团已创建");
    } catch (err) {
        alert(err.message || "创建失败");
    }
}

/* ========== 团状态操作 ========== */

async function wsAdminChangeStatus(gid, status) {
    const g = wsData.groups.find((x) => x.id === gid);
    if (!g || !WS_STATUS[status]) return;
    if (!confirm("把「" + g.name + "」改成「" + WS_STATUS[status].label + "」？\n时间轴会从今天重新算。")) return;
    try {
        await apiWsUpdateGroup(gid, { status });
        await wsRefresh();
        wsRenderAdmin();
    } catch (err) {
        alert(err.message || "操作失败");
    }
}

async function wsAdminSetCycle(gid, cycle) {
    const g = wsData.groups.find((x) => x.id === gid);
    const cyc = WS_CYCLES[cycle];
    if (!g || !cyc) return;
    if (!confirm("把「" + g.name + "」改成" + cyc.label + "（共 " + cyc.total + " 天）？\n当前阶段时间轴会从今天重新算。")) return;
    try {
        await apiWsUpdateGroup(gid, { cycle });
        await wsRefresh();
        wsRenderAdmin();
    } catch (err) {
        alert(err.message || "操作失败");
    }
}

async function wsAdminNextRound(gid) {
    const g = wsData.groups.find((x) => x.id === gid);
    if (!g) return;
    if (!confirm("给「" + g.name + "」开第 " + (g.round + 1) + " 轮？\n会回到宣传中，周期按当前模板重新算。")) return;
    try {
        await apiWsUpdateGroup(gid, { action: "nextRound" });
        await wsRefresh();
        wsRenderAdmin();
    } catch (err) {
        alert(err.message || "操作失败");
    }
}

async function wsAdminCancelGroup(gid) {
    const g = wsData.groups.find((x) => x.id === gid);
    if (!g) return;
    if (!confirm("把「" + g.name + "」标记为流团？\n这是终止状态，不占团长名额，之后还能开下一轮。")) return;
    try {
        await apiWsUpdateGroup(gid, { action: "cancel" });
        await wsRefresh();
        wsRenderAdmin();
    } catch (err) {
        alert(err.message || "操作失败");
    }
}

async function wsAdminToggleTag(gid, tag) {
    const g = wsData.groups.find((x) => x.id === gid);
    if (!g || !WS_TAGS[tag] || WS_TAGS[tag].auto) return;
    const cur = (g.tags || []).slice();
    const i = cur.indexOf(tag);
    if (i >= 0) cur.splice(i, 1);
    else cur.push(tag);
    try {
        await apiWsUpdateGroup(gid, { tags: cur });
        await wsRefresh();
        wsRenderAdmin();
        wsRenderLeaderPanel();
    } catch (err) {
        alert(err.message || "操作失败");
    }
}

/* ========== 团长后台 ========== */

let wsLeaderSelectedId = null;

function wsMyGroups() {
    const uid = wsUser && wsUser.uid;
    const name = wsUser && wsUser.name;
    return (wsData.groups || []).filter((g) => {
        if (wsIsAdmin) return true;
        if (uid && g.leaderUid) return g.leaderUid === uid;
        return !!name && g.leaderUser === name;
    });
}

function wsOpenLeaderPanel() {
    const modal = document.getElementById("modalWsLeader");
    if (!modal) return;
    modal.style.display = "flex";
    const mine = wsMyGroups();
    if (!wsLeaderSelectedId || !mine.some((g) => g.id === wsLeaderSelectedId)) {
        wsLeaderSelectedId = mine.length ? mine[0].id : null;
    }
    wsRenderLeaderPanel();
}

function wsLeaderSelectGroup(gid) {
    wsLeaderSelectedId = gid;
    wsRenderLeaderPanel();
}

function wsLeaderChangeStatus(gid) {
    const g = wsData.groups.find((x) => x.id === gid);
    if (!g) return;
    const list = WS_STATUS_FLOW.filter((s) => s !== g.status);
    const opts = list.map((s, i) => i + 1 + ". " + WS_STATUS[s].label).join("\n");
    const input = prompt("改成哪个状态？输入序号：\n" + opts);
    if (!input) return;
    const target = list[parseInt(input, 10) - 1];
    if (!target) return alert("序号不对");
    wsAdminChangeStatus(gid, target);
}

function wsLeaderChangeCycle(gid) {
    const g = wsData.groups.find((x) => x.id === gid);
    if (!g) return;
    const keys = Object.keys(WS_CYCLES);
    const opts = keys.map((k, i) => i + 1 + ". " + WS_CYCLES[k].label + "（" + WS_CYCLES[k].total + " 天）").join("\n");
    const input = prompt("换成哪个周期？输入序号：\n" + opts);
    if (!input) return;
    const target = keys[parseInt(input, 10) - 1];
    if (!target) return alert("序号不对");
    wsAdminSetCycle(gid, target);
}

function wsLeaderShowReopen(gid) {
    const g = wsData.groups.find((x) => x.id === gid);
    if (!g) return;
    const n = g.reopenWants || 0;
    const tip = n >= 30 ? "已经够 30 人了，可以考虑开下一轮。" : "还差 " + (30 - n) + " 人。";
    alert("「" + g.name + "」\n想要重开：" + n + " 人\n" + tip);
}

function wsRenderLeaderPanel() {
    const listEl = document.getElementById("wsLeaderGroupList");
    const detailEl = document.getElementById("wsLeaderDetail");
    if (!listEl || !detailEl) return;

    const all = wsMyGroups();
    const active = all.filter((g) => wsStatusOf(g).occupied);
    const ended = all.filter((g) => !wsStatusOf(g).occupied);

    const item = (g) => {
        const remain = wsGroupRemainDays(g);
        return '<div class="ws-leader-group-item ' + (wsLeaderSelectedId === g.id ? "active" : "") + '" onclick="wsLeaderSelectGroup(\'' + g.id + '\')">' +
            '<div class="ws-leader-group-name">' + wsEscape(g.name) + "</div>" +
            '<div class="ws-leader-group-meta">' + wsStatusBadgeHtml(g) + (remain === null ? "" : " · 还剩 " + remain + " 天") + "</div>" +
            "</div>";
    };

    let html = '<div class="ws-leader-actions" style="margin-bottom:10px;">' +
        '<button class="btn-ui-primary ws-mini-btn" style="width:100%;" onclick="wsLeaderNewGroup()">+ 开新团</button>' +
        "</div>";

    // 重开意愿到线：给团长亮一条提醒
    const reopenAlerts = all.filter((g) => !wsStatusOf(g).occupied && (g.reopenWants || 0) >= WS_REOPEN_THRESHOLD);
    if (reopenAlerts.length) {
        html += '<div class="ws-reopen-alert">' +
            reopenAlerts.map((g) => wsEscape(g.name) + " · " + (g.reopenWants || 0) + " 人想重开").join("<br>") +
            "</div>";
    }

    html += '<div class="ws-leader-group-meta" style="margin-bottom:4px;">进行中 ' + active.length + " / 2</div>";
    html += active.map(item).join("") || '<div class="ws-leader-group-meta">还没有进行中的团</div>';
    if (ended.length) {
        html += '<div class="ws-leader-group-meta" style="margin-top:10px;">已结束 ' + ended.length + "</div>";
        html += ended.map(item).join("");
    }
    listEl.innerHTML = html;

    const g = all.find((x) => x.id === wsLeaderSelectedId);
    if (!g) {
        detailEl.innerHTML = '<div class="ws-leader-group-meta">还没有团。点上面「+ 开新团」建一个，建好就能上架商品。</div>';
        return;
    }

    const cyc = WS_CYCLES[g.cycle] || WS_CYCLES.standard;
    const remain = wsGroupRemainDays(g);
    const idx = WS_STATUS_FLOW.indexOf(g.status);

    const segs = WS_STATUS_FLOW.map((s, i) => {
        const w = cyc.phases[s] || 0;
        if (!w) return "";
        const cls = i < idx ? "done" : "";
        return '<div class="ws-leader-phase-seg ' + cls + '" title="' + WS_STATUS[s].label + " " + w + '天"><i style="background:' + WS_STATUS[s].color + ';"></i></div>';
    }).join("");

    const myProducts = (wsData.products || []).filter((p) => p.groupId === g.id);
    const needGrouping = myProducts.length > 2;
    const byTag = {};
    myProducts.forEach((p) => {
        const k = p.groupTag || "未分组";
        (byTag[k] = byTag[k] || []).push(p);
    });
    let prodHtml = "";
    Object.keys(byTag).forEach((k) => {
        const arr = byTag[k];
        const rows = arr.map((p) => {
            const label = p.status === "pending" ? "待审核" : p.status === "offline" ? "已下架" : p.status === "gray" ? "已变灰" : "在售";
            const pnum = wsPriceText(p.price);
            const priceBit = pnum ? '<b class="ws-price-cell">¥' + wsEscape(pnum) + "</b>" : '<span style="color:#b0b0b0;">价格待补</span>';
            return '<div class="ws-leader-product-row"><span>' + wsEscape(p.code || "") + " · " + wsEscape(p.name) +
                ' <button class="btn-ui-secondary ws-mini-btn" style="font-size:11px;padding:1px 6px;" onclick="wsLeaderEditPrice(\'' + p.id + '\')">改价</button></span>' +
                "<span>" + priceBit + " · " + label + " · 想要 " + wsProductWantCount(p) + "</span></div>";
        }).join("");
        if (needGrouping) {
            prodHtml += '<details class="ws-archived-more" open><summary>' + wsEscape(k) + "（" + arr.length + "）</summary>" + rows + "</details>";
        } else {
            prodHtml += rows;
        }
    });
    if (!myProducts.length) prodHtml = '<div class="ws-admin-hint">这个团还没有制品。</div>';

    const tagBtns = Object.keys(WS_TAGS).filter((k) => !WS_TAGS[k].auto).map((k) => {
        const on = (g.tags || []).indexOf(k) >= 0;
        return '<button class="btn-ui-secondary ws-mini-btn' + (on ? " on" : "") + '" onclick="wsAdminToggleTag(\'' + g.id + "','" + k + "')\">" + (on ? "✓ " : "") + WS_TAGS[k].label + "</button>";
    }).join("");

    detailEl.innerHTML =
        '<div class="ws-list-row"><span style="font-size:15px;font-weight:700;">' + wsEscape(g.name) + "</span><span>" + wsStatusBadgeHtml(g) + "</span></div>" +
        '<div class="ws-admin-hint">' + cyc.label + "（" + cyc.total + " 天）· 第 " + g.round + " 轮 · " + wsFormatDate(g.startAt) + " ~ " + wsFormatDate(g.endAt) + (remain === null ? "" : " · 当前阶段还剩 " + remain + " 天") + "</div>" +
        '<div class="ws-leader-phase-bar">' + segs + "</div>" +
        '<div class="ws-leader-actions">' +
        '<button class="btn-ui-secondary ws-mini-btn" onclick="wsLeaderChangeStatus(\'' + g.id + '\')">改状态</button>' +
        '<button class="btn-ui-secondary ws-mini-btn" onclick="wsLeaderChangeCycle(\'' + g.id + '\')">改周期</button>' +
        '<button class="btn-ui-secondary ws-mini-btn" onclick="wsLeaderEditDates(\'' + g.id + '\')">改日期</button>' +
        '<button class="btn-ui-primary ws-mini-btn" onclick="wsAdminNextRound(\'' + g.id + '\')">开下一轮</button>' +
        '<button class="btn-ui-tag-del ws-mini-btn" onclick="wsAdminCancelGroup(\'' + g.id + '\')">标记流团</button>' +
        '<button class="btn-ui-secondary ws-mini-btn" onclick="wsLeaderShowReopen(\'' + g.id + '\')">看重开意愿</button>' +
        "</div>" +
        '<div class="ws-leader-actions">' + tagBtns + "</div>" +
        '<div class="ws-list-row" style="margin-top:6px;"><b style="font-size:13px;">制品清单</b>' +
        '<button class="btn-ui-secondary ws-mini-btn" onclick="wsOpenListModal(\'' + g.id + '\')">+ 加制品</button></div>' +
        prodHtml;
}

/** 团长补/改预估单价。老制品上架时没这个字段，得留个口子补上 */
async function wsLeaderEditPrice(pid) {
    const p = (wsData.products || []).find((x) => x.id === pid);
    if (!p) return;
    const cur = wsPriceText(p.price);
    const input = prompt("预估单价（元），只填数字", cur);
    if (input === null) return;
    const v = String(input).trim();
    if (!v || Number.isNaN(Number(v)) || Number(v) < 0) return alert("请填写有效数字");
    try {
        await apiUpdateProduct(pid, { price: v });
        await wsRefresh();
    } catch (err) {
        alert(err.message || "保存失败");
    }
}

/** 建团时日期填错（结束早于开始、或者已经过了截止）只能靠这个救 */
async function wsLeaderEditDates(gid) {
    const g = wsData.groups.find((x) => x.id === gid);
    if (!g) return;
    // 用本地时区取日期：toISOString 是 UTC，东八区会差一天
    const ymd = (ms) => {
        if (!ms) return "";
        const d = new Date(ms);
        return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    };
    const curStart = ymd(g.startAt);
    const curEnd = ymd(g.endAt);
    const start = prompt("开始日期（YYYY-MM-DD）", curStart);
    if (start === null) return;
    const end = prompt("结束日期（YYYY-MM-DD）", curEnd);
    if (end === null) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) {
        return alert("日期格式要对，比如 2026-12-20");
    }
    const sMs = new Date(start + "T00:00:00").getTime();
    const eMs = new Date(end + "T23:59:59").getTime();
    if (eMs <= sMs) return alert("结束日期要晚于开始日期");
    try {
        await apiWsUpdateGroup(gid, { startAt: sMs, endAt: eMs });
        await wsRefresh();
        wsRenderLeaderPanel();
        alert("日期改好了，现在可以上架");
    } catch (err) {
        alert(err.message || "保存失败");
    }
}

function wsLeaderNewGroup() {
    const active = wsMyGroups().filter((g) => wsStatusOf(g).occupied);
    if (active.length >= 2) return alert("已经有 2 个团在开了，先结掉一个再开新的");
    const m = document.getElementById("modalWsNewGroup");
    if (!m) return;
    document.getElementById("wsNewGroupName").value = "";
    document.getElementById("wsNewGroupStart").value = new Date().toISOString().slice(0, 10);
    document.getElementById("wsNewGroupEnd").value = "";
    document.getElementById("wsNewGroupCycle").value = "standard";
    document.getElementById("wsNewGroupQuota").textContent = "进行中 " + active.length + " / 2";
    wsOnNewGroupCycleChange();
    m.style.display = "flex";
}

function wsOnNewGroupCycleChange() {
    const el = document.getElementById("wsNewGroupCycle");
    const out = document.getElementById("wsNewGroupPreview");
    if (!el || !out) return;
    const c = WS_CYCLES[el.value] || WS_CYCLES.standard;
    const parts = WS_STATUS_FLOW.map((s) => {
        const d = c.phases[s] || 0;
        return d > 0 ? WS_STATUS[s].label + " " + d + " 天" : "";
    }).filter(Boolean);
    out.textContent = c.label + "共 " + c.total + " 天：" + parts.join(" · ");
}

async function wsSubmitNewGroup() {
    const btn = document.getElementById("wsNewGroupSubmit");
    // 手机上点一下没反馈容易连点，一建就是两个一模一样的团
    if (btn && btn.disabled) return;
    const name = document.getElementById("wsNewGroupName").value.trim();
    if (!name) return alert("请填写团名");
    const start = document.getElementById("wsNewGroupStart").value;
    if (!start) return alert("请选择开始日期");
    const cycle = document.getElementById("wsNewGroupCycle").value;
    const end = document.getElementById("wsNewGroupEnd").value;
    // 结束日期填成过去、或者比开始还早，建出来就是个死团，上架接口会一直拒
    if (end) {
        const sMs = new Date(start + "T00:00:00").getTime();
        const eMs = new Date(end + "T23:59:59").getTime();
        if (eMs <= sMs) return alert("结束日期要晚于开始日期，检查一下是不是填反了\n开始：" + start + "\n结束：" + end);
    }
    // 建团就带标签：有的团一开团就是现货，直接能发
    const tagEl = document.getElementById("wsNewGroupTag");
    const tag = tagEl ? tagEl.value : "";
    if (btn) {
        btn.disabled = true;
        btn.textContent = "创建中…";
    }
    try {
        await apiWsCreateGroup({
            name,
            startAt: new Date(start + "T00:00:00").getTime(),
            cycle,
            endAt: end ? new Date(end + "T23:59:59").getTime() : undefined,
            tags: tag ? [tag] : [],
        });
        closeM("modalWsNewGroup");
        await wsRefresh();
        wsRenderLeaderPanel();
        alert("开团成功");
    } catch (err) {
        alert(err.message || "开团失败");
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.textContent = "开团";
        }
    }
}

async function wsToggleGroup(gid) {
    const g = wsData.groups.find((x) => x.id === gid);
    if (!g) return;
    try {
        await apiWsUpdateGroup(gid, { active: !g.active });
        await wsRefresh();
        wsRenderAdmin();
    } catch (err) {
        alert(err.message || "操作失败");
    }
}

async function wsSetProductStatus(pid, status) {
    try {
        await apiUpdateProduct(pid, { status });
        if (status === "offline") {
            wsEnsureCarouselConfig();
            const cfg = wsData.carouselConfig;
            if ((cfg.customIds || []).includes(pid)) {
                cfg.customIds = cfg.customIds.filter((id) => id !== pid);
                if (cfg.banners) delete cfg.banners[pid];
                await apiWsSaveCarousel({
                    customCount: cfg.customCount,
                    customIds: cfg.customIds,
                    banners: cfg.banners || {}
                });
            }
        }
        await wsRefresh();
        wsRenderAdmin();
    } catch (err) {
        alert(err.message || "操作失败");
    }
}

// 审核通过制品
async function wsApproveProduct(pid) {
    const p = wsData.products.find((x) => x.id === pid);
    if (!p) return;
    if (!confirm(`确认通过「${p.name}」的上架申请？`)) return;
    try {
        await apiUpdateProduct(pid, { status: "active" });
        await wsRefresh();
        wsRenderAdmin();
        alert("已上架！");
    } catch (err) {
        alert(err.message || "操作失败");
    }
}

// 驳回制品（删除）
async function wsRejectProduct(pid) {
    const p = wsData.products.find((x) => x.id === pid);
    if (!p) return;
    if (!confirm(`确认驳回「${p.name}」？制品将被删除。`)) return;
    try {
        await apiDeleteProduct(pid);
        await wsRefresh();
        wsRenderAdmin();
        alert("已驳回！");
    } catch (err) {
        alert(err.message || "操作失败");
    }
}

function wsToggleFeatured(pid) {
    wsEnsureCarouselConfig();
    const cfg = wsData.carouselConfig;
    const ids = cfg.customIds;
    const i = ids.indexOf(pid);
    if (i >= 0) {
        ids.splice(i, 1);
    } else {
        if ((cfg.customCount || 0) === 0) {
            if (!confirm("当前没有自定义位。是否设为 1 个自定义位并加入该商品？")) return;
            cfg.customCount = 1;
        }
        if (ids.length >= cfg.customCount) {
            alert(`自定义位已满（${cfg.customCount}/${WS_CAROUSEL_MAX}），请在管理后台调整数量或移除商品`);
            return;
        }
        ids.push(pid);
    }
    wsRenderAdmin();
    wsRenderCarousel();
    wsPersistCarousel();
}

/** 展开 / 收起「新建大分类」 */
function wsToggleNewCat(force) {
    const box = document.getElementById("wsNewCatBox");
    if (!box) return;
    const open = typeof force === "boolean" ? force : box.hidden;
    box.hidden = !open;
    if (open) {
        const el = document.getElementById("wsAdminCatName");
        if (el) el.focus();
    }
}

/** 往已有大分类里加小分类（就是「娃娃」下面再加「30cm娃」这种） */
async function wsAddSubToCat(catId) {
    const cat = (wsData.categories || []).find((c) => c.id === catId);
    if (!cat) return alert("分类不存在，请刷新后重试");
    const input = document.getElementById("wsCatAdd_" + catId);
    if (!input) return;
    const subs = input.value
        .split(/[,，]/)
        .map((x) => x.trim())
        .filter(Boolean);
    if (!subs.length) return alert("先填要加的小类名");

    const merged = [...(cat.subs || [])];
    subs.forEach((x) => {
        if (!merged.includes(x)) merged.push(x);
    });
    if (merged.length === (cat.subs || []).length) return alert("这些小类已经有了");

    input.disabled = true;
    try {
        await apiWsUpdateCategory(catId, merged, cat.name);
        input.value = "";
        await wsRefresh();
        wsRenderAdmin();
    } catch (err) {
        alert(err.message || "操作失败");
    } finally {
        input.disabled = false;
    }
}

/** 新建一个大分类（小类可以先留空，之后一个个加） */
async function wsAdminAddCategory() {
    const nameEl = document.getElementById("wsAdminCatName");
    const subsEl = document.getElementById("wsAdminCatSubs");
    const name = ((nameEl && nameEl.value) || "").trim();
    if (!name) return alert("请填写大分类名");
    if ((wsData.categories || []).some((c) => c.name === name)) {
        return alert("这个大类已经有了，直接在下面它那一栏里加小类就行");
    }
    const subs = ((subsEl && subsEl.value) || "")
        .split(/[,，]/)
        .map((x) => x.trim())
        .filter(Boolean);

    try {
        await apiWsCreateCategory(name, subs);
        if (nameEl) nameEl.value = "";
        if (subsEl) subsEl.value = "";
        wsToggleNewCat(false);
        await wsRefresh();
        wsRenderAdmin();
    } catch (err) {
        alert(err.message || "操作失败");
    }
}

/** 制品管理列表：搜名字或编号 + 按状态筛，多了就滚 */
function wsRenderAdminProducts() {
    const wrap = document.getElementById("wsAdminProducts");
    if (!wrap) return;
    const q = ((document.getElementById("wsAdminProdSearch") || {}).value || "").trim().toLowerCase();
    const st = (document.getElementById("wsAdminProdFilter") || {}).value || "all";

    const pool = wsData.products.filter((p) => p.status !== "pending");
    let list = pool;
    if (st !== "all") list = list.filter((p) => (p.status || "active") === st);
    if (q) {
        list = list.filter(
            (p) =>
                String(p.name || "").toLowerCase().includes(q) ||
                String(p.code || "").toLowerCase().includes(q)
        );
    }

    const cnt = document.getElementById("wsAdminProdCount");
    if (cnt) {
        cnt.textContent =
            q || st !== "all" ? `筛出 ${list.length} 个 / 共 ${pool.length} 个制品` : `共 ${pool.length} 个制品`;
    }

    if (!list.length) {
        wrap.innerHTML = `<div class="ws-admin-empty">${q || st !== "all" ? "没有符合条件的制品" : "暂无制品"}</div>`;
        return;
    }

    wrap.innerHTML = list
        .map((p) => {
            const g = wsData.groups.find((x) => x.id === p.groupId);
            const catLine = [p.majorCat, p.minorCat].filter(Boolean).join(" / ") || "未分类";
            return `<div class="ws-admin-prod-row">
                <button type="button" class="ws-admin-prod-name" onclick="wsOpenProduct('${p.id}')">
                    <b>${wsEscape(p.name)}</b>${wsPriceText(p.price) ? `<span class="ws-price-cell" style="margin-left:8px;">¥${wsEscape(wsPriceText(p.price))}</span>` : `<span style="margin-left:8px;color:#b0b0b0;font-size:12px;">价格待补</span>`}
                    <span class="ws-admin-prod-meta">${wsEscape(p.code || "—")} · ${wsEscape(g && g.name ? g.name : "未归团")} · ${wsEscape(catLine)}</span>
                </button>
                <span class="ws-admin-prod-actions">
                    <button class="btn-ui-secondary" onclick="wsSetProductStatus('${p.id}','active')">上架</button>
                    <button class="btn-ui-secondary" onclick="wsSetProductStatus('${p.id}','gray')">变灰</button>
                    <button class="btn-ui-tag-del" onclick="wsSetProductStatus('${p.id}','offline')">下架</button>
                    <button class="btn-ui-secondary" onclick="wsToggleFeatured('${p.id}')">${wsIsInCarouselCustom(p.id) ? "取消推荐" : "加入推荐"}</button>
                </span>
            </div>`;
        })
        .join("");
}

/** 删掉某个大分类下的一个小类（按下标定位，避免小类名里的引号破坏 onclick） */
async function wsRemoveCatSubAt(catId, idx) {
    const cat = (wsData.categories || []).find((c) => c.id === catId);
    if (!cat) return;
    const sub = (cat.subs || [])[idx];
    if (sub === undefined) return;
    if (!confirm(`从「${cat.name}」里删掉小类「${sub}」？`)) return;
    try {
        await apiWsUpdateCategory(catId, (cat.subs || []).filter((s) => s !== sub), cat.name);
        await wsRefresh();
        wsRenderAdmin();
    } catch (err) {
        alert(err.message || "操作失败");
    }
}

async function wsRemoveCategory(catId) {
    if (!confirm("确定删除该分类？")) return;
    try {
        await apiWsDeleteCategory(catId);
        await wsRefresh();
        wsRenderAdmin();
    } catch (err) {
        alert(err.message || "操作失败");
    }
}

/** 演示：加载示例团与商品（管理员测试用，数据落库） */
async function wsDemoSeedWorkshop() {
    if (!wsIsAdmin) return alert("仅管理员可用");
    if (!wsUser?.uid) return alert("登录信息缺失，请重新从米米宇宙进入");
    try {
        // 1. 确保自己是团长
        await apiWsGrantLeader(wsUser.uid, 30);
        await wsBootstrap();
        const leaderName = wsUser.name;

        // 2. 找自己名下第一个有效团，没有就建
        const myRec = wsLeaderRecord();
        let g = (myRec?.groupIds || [])
            .map((id) => wsData.groups.find((x) => x.id === id))
            .find(Boolean);
        if (!g) {
            g = await apiWsCreateGroup({
                name: "演示团·米米好物",
                leaderUser: leaderName,
                startAt: Date.now() - 86400000,
                endAt: Date.now() + 30 * 86400000,
                maxProducts: 10
            });
        }

        // 3. 补 3 件演示商品
        const demos = [
            { name: "手工玉米挂件", desc: "演示商品 A", majorCat: "挂件饰品", minorCat: "亚克力挂件", price: "39" },
            { name: "校园文创徽章", desc: "演示商品 B", majorCat: "徽章吧唧", minorCat: "圆形吧唧", price: "25" },
            { name: "10cm 棉花娃娃", desc: "演示商品 C", majorCat: "娃娃", minorCat: "10cm娃", price: "128" }
        ];
        const added = [];
        for (const d of demos) {
            if (wsData.products.some((p) => p.name === d.name && p.groupId === g.id)) continue;
            const res = await apiCreateProduct({
                groupId: g.id,
                name: d.name,
                desc: d.desc,
                price: d.price || "",
                majorCat: d.majorCat,
                minorCat: d.minorCat,
                image: "",
                contactImage: "",
                hasQuestion: false
            });
            if (res?.product?.code) added.push(res.product.code);
        }

        await wsRefresh();
        alert(`演示数据已加载！\n团长：${leaderName}\n团名：${g.name}\n商品编号：${added.join("、") || "（已有商品未重复添加）"}\n\n可在管理后台用编号配置精品推荐。`);
    } catch (err) {
        alert(err.message || "演示数据加载失败");
    }
}

/** 演示：当前登录账号直接成为团长（跳过审核） */
async function wsDemoMakeCurrentUserLeader() {
    wsSyncFromMain();
    if (!wsUser?.uid) return alert("请先登录");
    if (!wsIsAdmin && !confirm("仅建议管理员用于测试。确定将当前账号设为团长？")) return;
    try {
        await apiWsGrantLeader(wsUser.uid, 30);
        await wsRefresh();
        alert(`已为「${wsUser.name}」开通团长资格（30天）。\n请让管理员在后台「创建团」后，即可使用「我要上架」。\n或点击「加载演示数据」自动创建演示团与商品。`);
    } catch (err) {
        alert(err.message || "操作失败");
    }
}

function wsInit() {
    // 解析 iframe 注入的 token/用户名/角色（api.js 也提供解析函数）
    if (typeof apiParseAuthFromUrl === "function") apiParseAuthFromUrl();
    wsSyncFromMain();

    // 首屏先用本地缓存渲染分类树（数据可能过期，随后被 API 覆盖）
    wsLoadCache();
    wsRenderCategoryTree();

    const workshopOnly = new URLSearchParams(window.location.search).get("workshopOnly") === "true";
    if (workshopOnly) {
        // 作坊独立 iframe：进入即拉数据、弹免责声明
        if (wsHasAuth()) {
            wsEnterPage();
        } else {
            wsShowEnterHint();
        }
    } else if (wsHasAuth()) {
        // 课程表页内嵌的作坊 Tab：预加载数据，切到 W 页时直接渲染
        if (!wsBootstrapping) {
            wsBootstrapping = wsBootstrap()
                .then(() => { wsUpdateToolbar(); })
                .catch((err) => console.warn("作坊预加载失败:", err))
                .finally(() => { wsBootstrapping = null; });
        }
    }
}

document.addEventListener("DOMContentLoaded", wsInit);
