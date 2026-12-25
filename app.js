// ⚠️ Cloudflare Worker 后端域名（末尾不要加斜杠）
const API_BASE = 'https://898598.xyz';

/** 本机稳定设备 ID（localStorage），用于账号多设备上限统计：电脑/手机/平板各算一台 */
function getWebDeviceId() {
  const KEY = 'tvbox_device_id_v1';
  try {
    let id = localStorage.getItem(KEY);
    if (id && /^[a-zA-Z0-9_-]{8,64}$/.test(id)) return id;
    const rand = (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID().replace(/-/g, '')
      : (Date.now().toString(36) + Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 12));
    id = ('w' + rand).slice(0, 32);
    localStorage.setItem(KEY, id);
    return id;
  } catch (e) {
    return 'wfallback' + String(Date.now()).slice(-10);
  }
}

function deviceHeaders(extra = {}) {
  const h = { ...extra };
  try { h['X-Device-Id'] = getWebDeviceId(); } catch (e) {}
  return h;
}

/** 带设备 ID 的 fetch，便于服务端按设备计数 */
async function apiFetch(path, options = {}) {
  const opts = { ...options };
  const headers = deviceHeaders(opts.headers || {});
  if (opts.body && !headers['Content-Type'] && !(opts.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  opts.headers = headers;
  return fetch(API_BASE + path, opts);
}


// 12 款可选用户头像图标
const AVATAR_OPTIONS = [
  { icon: '🎬', label: '影视迷' },
  { icon: '🦊', label: '极速狐' },
  { icon: '🐱', label: '追剧猫' },
  { icon: '🚀', label: '宇航员' },
  { icon: '🎮', label: '玩家' },
  { icon: '🐼', label: '国宝' },
  { icon: '🦉', label: '夜猫子' },
  { icon: '🎧', label: '音浪' },
  { icon: '🌟', label: '星探' },
  { icon: '🐉', label: '龙腾' },
  { icon: '🦁', label: '狮王' },
  { icon: '🍿', label: '爆米花' }
];

// 默认脱敏点播专线（启动后自动通过 /api/vod-sites 与后台实时同步）
function indexToRouteAlias(idx) {
  let n = Math.max(0, Number(idx) || 0);
  let letters = '';
  do {
    letters = String.fromCharCode(65 + (n % 26)) + letters;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return `路线${letters}`;
}

const DEFAULT_VOD_SITES = Array.from({ length: 21 }, (_, i) => ({
  key: `route_site_${String(i + 1).padStart(2, '0')}`,
  rawKey: `site_${String(i + 1).padStart(2, '0')}`,
  name: indexToRouteAlias(i),
  defaultRank: i + 1,
  healthScore: 0
}));

let currentSites = DEFAULT_VOD_SITES.map(s => ({ ...s }));
let dynamicPlans = [];
let flipCardConfig = null;
let flipCardPendingOrders = [];
let flipCardHistory = [];
let flipCardLatestDraw = null;
let flipCardActiveOrderNo = '';
let flipCardActiveDraw = null;
let currentMemberActivities = null;
let currentActivityFilter = 'all';
let currentPlanCategory = 'all';
let summaryChannels = [];
let currentSummaryGroup = 'all';
let currentTrialDays = 10;
let currentVodCount = 21;
let currentLiveCount = 49;
let currentOnsitePrice = 99;
let couponsEnabled = false;
let inviteRewardPercent = 10;
let tokenChangeDays = 90;
let ipLimit24h = 6;
let ipBanDays = 3;
let vodWebFreeOpen = true;
let vodDailyFreeLimit = 0;
let vodHistoryLimit = 10;
let defaultVodSkipIntroSec = 130; // 默认跳过片头 02:10
let defaultVodSkipOutroSec = 150; // 默认跳过片尾 02:30
let phoneRegisterActive = true;
let phoneRegisterDeadline = '';
let phoneRegisterRequireWho = true;
let phoneRegisterWhoPlaceholder = '如：表哥张三 / 同事小李 / 朋友王五';
let phoneRegisterApprovalMode = 'pending_approve';
let currentRegisterMethod = 'email';
let webLiveMaxChannels = 5;
let webLiveMaxCctv = 3;
let webLiveMaxSatellite = 5;
let currentUser = null;
let checkLoginPromise = null;
const USER_CACHE_KEY = 'tvbox_user_cache_v1';
let isRegisterMode = true;
let selectedPlan = null;
let appliedCoupon = null;
let selectedPayMethod = 'wechat';
let wechatQrUrl = 'wechat_qr.png';
let alipayQrUrl = 'alipay_qr.png';
let alipayPayLink = '';
let surveyEnabled = false;
let surveyRewardDays = 5;
let groupbuyEnabled = false;
let groupbuySize = 5;
let groupbuyRewardType = 'days_pct';
let groupbuyDiscountPercent = 85;
let groupbuyBonusPercent = 15;
let groupbuyLeaderBonusPercent = 100;

function setGuestOrderCache(obj) {
  const str = JSON.stringify(obj);
  try { localStorage.setItem('tvbox_pending_guest_order', str); } catch (e) {}
  try { document.cookie = 'tvbox_pgo=' + encodeURIComponent(str) + '; max-age=' + (7 * 86400) + '; path=/; SameSite=Lax'; } catch (e) {}
}
function getGuestOrderCache() {
  try {
    const ls = localStorage.getItem('tvbox_pending_guest_order');
    if (ls) return JSON.parse(ls);
  } catch (e) {}
  try {
    const m = document.cookie.match(/(?:^|; )tvbox_pgo=([^;]+)/);
    if (m && m[1]) return JSON.parse(decodeURIComponent(m[1]));
  } catch (e) {}
  return null;
}
function clearGuestOrderCache() {
  try { localStorage.removeItem('tvbox_pending_guest_order'); } catch (e) {}
  try { document.cookie = 'tvbox_pgo=; max-age=0; path=/'; } catch (e) {}
}
let pollTimer = null;
let codeCooldown = 0;
let codeTimer = null;
let resetCodeCooldown = 0;
let resetCodeTimer = null;
let toastTimer = null;

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('year').textContent = new Date().getFullYear();
  if (/MicroMessenger/i.test(navigator.userAgent || '')) {
    document.getElementById('wxBrowserBar')?.classList.remove('hidden');
  }
  initPasswordToggles();
  initTheme();
  renderAvatarPicker();
  renderSiteList();
  bindEvents();
  captureInviteRef();
  loadPublicConfigAndSites();
  loadChannelSummary();
  loadFreeLivePlayer();
  loadVodHotMovies();
  renderVodHistoryPanel();
  hydrateCachedUserForToken();
  checkLoginPromise = checkLoginState();
  checkPendingGuestOrderOnLoad();
  handleInitialUrlRoute();
});

// ================= 深色/浅色主题：按北京时间昼夜自动切换（06:00-17:59 浅色 / 18:00-05:59 深色） =================
function getBeijingTimeInfo() {
  const bj = new Date(Date.now() + 8 * 3600000);
  const hour = bj.getUTCHours();
  const dateStr = bj.toISOString().slice(0, 10);
  const isDay = hour >= 6 && hour < 18;
  return {
    dateStr,
    hour,
    isDay,
    periodKey: `${dateStr}-${isDay ? 'day' : 'night'}`,
    autoTheme: isDay ? 'light' : 'dark'
  };
}

function getBeijingDateStr() {
  return getBeijingTimeInfo().dateStr;
}

function initTheme() {
  syncThemeWithBeijingTime();
  setInterval(syncThemeWithBeijingTime, 60000);
}

function syncThemeWithBeijingTime() {
  const info = getBeijingTimeInfo();
  const ovPeriod = localStorage.getItem('tvbox_theme_override_period');
  const saved = localStorage.getItem('tvbox_theme');
  const target = (ovPeriod === info.periodKey && (saved === 'light' || saved === 'dark'))
    ? saved
    : info.autoTheme;
  applyTheme(target, false);
}

function applyTheme(theme, isManual = false) {
  document.documentElement.setAttribute('data-theme', theme);
  if (isManual) {
    const info = getBeijingTimeInfo();
    localStorage.setItem('tvbox_theme', theme);
    localStorage.setItem('tvbox_theme_override_period', info.periodKey);
  }
  const btn = document.getElementById('themeToggleBtn');
  if (btn) {
    btn.textContent = theme === 'dark' ? '☀️' : '🌙';
    btn.title = theme === 'dark'
      ? '当前深色主题（按北京时间自动切换，点击手动切换浅色）'
      : '当前浅色主题（按北京时间自动切换，点击手动切换深色）';
  }
}

// ================= 动态设置网站 Icon（同步更新浏览器标签页、收藏夹图标与导航栏 Logo） =================
function applySiteIcon(iconUrl) {
  const clean = String(iconUrl || '').trim();
  if (!clean || !/^https?:\/\//i.test(clean)) {
    localStorage.removeItem('tvbox_site_icon_url');
    return;
  }
  localStorage.setItem('tvbox_site_icon_url', clean);
  ['siteFavicon', 'siteShortcutIcon', 'siteAppleIcon'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.href = clean;
  });
  const logoEl = document.querySelector('.brand-logo');
  if (logoEl) {
    logoEl.innerHTML = `<img src="${escapeHtml(clean)}" alt="icon" class="brand-logo-img" onerror="this.parentElement.textContent='📺'">`;
  }
}

// ================= 轻提示 Toast =================
function updateIpRuleTexts() {
  const banLabel = ipBanDays > 0 ? `${ipBanDays}天` : '永久';
  document.querySelectorAll('.js-ip-limit').forEach(el => { el.textContent = String(ipLimit24h); });
  document.querySelectorAll('.js-ip-ban-days').forEach(el => { el.textContent = banLabel; });
  const hide = ipLimit24h <= 0;
  document.getElementById('registerIpRuleTip')?.classList.toggle('hidden', hide);
  document.querySelectorAll('.js-ip-rule-line').forEach(el => el.classList.toggle('hidden', hide));
}

/** 密码框眼睛：显示/隐藏明文 */
function initPasswordToggles(root = document) {
  root.querySelectorAll('.pwd-toggle').forEach(btn => {
    if (btn.dataset.bound === '1') return;
    btn.dataset.bound = '1';
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-pwd-target');
      const input = id ? document.getElementById(id) : btn.parentElement?.querySelector('input');
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.textContent = show ? '🙈' : '👁';
      btn.setAttribute('aria-label', show ? '隐藏密码' : '显示密码');
    });
  });
}

function showToast(msg, duration = 2600) {
  const box = document.getElementById('toastBox');
  if (!box) return;
  box.textContent = msg;
  box.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.add('hidden'), duration);
}

// ================= App 级分栏视图切换 =================
function switchView(tabName) {
  const tabAliasMap = { speed: 'vod', channels: 'live', install: 'guide', plans: 'home', tv: 'home' };
  tabName = tabAliasMap[tabName] || tabName;
  // 离开对应页面时自动停止并销毁播放器，防止后台串音和偷跑流量
  if (tabName !== 'live' && typeof stopFreeLivePlayer === 'function') stopFreeLivePlayer();
  if (tabName !== 'vod' && typeof closeVodModal === 'function') closeVodModal();
  if (tabName !== 'guide' && typeof stopTutorialVideo === 'function') stopTutorialVideo();

  document.querySelectorAll('.tab-view').forEach(v => v.classList.remove('active'));
  const target = document.getElementById('view-' + tabName);
  if (target) target.classList.add('active');

  document.querySelectorAll('[data-nav]').forEach(el => {
    if (el.classList.contains('nav-pill') || el.classList.contains('mnav-item')) {
      el.classList.toggle('active', el.dataset.nav === tabName);
    }
  });
  const titleMap = {
    vod: '898598.xyz - 免费在线高清点播 · TVBox 电视直播源与订阅配置',
    live: '精选央卫视高清直播 · 898598.xyz TVBox电视资源',
    home: 'TVBox 电视大屏订阅与以物换会员 · 898598.xyz',
    guide: 'TVBox 安装与订阅导入图文教程 · 898598.xyz',
    mine: '会员中心与多端云同步 · 898598.xyz'
  };
  if (titleMap[tabName]) document.title = titleMap[tabName];

  if (tabName === 'vod') scheduleSilentSiteCalibration(false);
  if (tabName !== 'vod') document.getElementById('vodTvOnlyOverlay')?.classList.add('hidden');
  try {
    const u = new URL(location.href);
    if (tabName === 'vod') u.searchParams.delete('tab');
    else u.searchParams.set('tab', tabName);
    if (tabName !== 'vod') u.searchParams.delete('vod');
    u.searchParams.delete('barter');
    history.replaceState(null, '', u.pathname + (u.search ? u.search : ''));
  } catch (e) {}
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function bindEvents() {
  document.getElementById('themeToggleBtn')?.addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme') || 'dark';
    const next = cur === 'dark' ? 'light' : 'dark';
    applyTheme(next, true);
    showToast(`已切换为${next === 'light' ? '浅色' : '深色'}主题（下次北京时间昼夜交替时自动跟随）`, 2400);
  });
  document.getElementById('customTokenInput')?.addEventListener('input', updateCustomTokenPreview);
  document.getElementById('confirmCustomTokenBtn')?.addEventListener('click', submitCustomToken);

  // 所有分栏切换触发器
  document.querySelectorAll('[data-nav]').forEach(el => {
    el.addEventListener('click', (e) => {
      if (el.tagName === 'A') e.preventDefault();
      switchView(el.dataset.nav);
    });
  });

  // 登录/注册入口
  document.getElementById('loginOpen').onclick = () => openAuthModal(false);
  const heroTrialEl = document.getElementById('heroTrialBtn');
  if (heroTrialEl) {
    heroTrialEl.onclick = () => {
      if (currentUser) { switchView('mine'); return; }
      openAuthModal(true);
    };
  }
  document.getElementById('mineRegisterBtn').onclick = () => openAuthModal(true);
  document.getElementById('mineLoginBtn').onclick = () => openAuthModal(false);
  document.getElementById('userAvatarBtn').onclick = () => switchView('mine');

  // 头像选择器
  document.getElementById('openAvatarPickerBtn').onclick = () => {
    renderAvatarPicker();
    document.getElementById('avatarModal').classList.remove('hidden');
  };

  document.getElementById('switchAuth').onclick = (e) => {
    e.preventDefault();
    openAuthModal(!isRegisterMode);
  };

  document.getElementById('openResetPwd').onclick = (e) => {
    e.preventDefault();
    document.getElementById('authModal').classList.add('hidden');
    document.getElementById('resetMsg').textContent = '';
    document.getElementById('resetModal').classList.remove('hidden');
  };
  document.getElementById('sendResetCodeBtn').onclick = sendResetCode;
  document.getElementById('confirmResetPwdBtn').onclick = confirmResetPassword;

  document.querySelectorAll('.close').forEach(btn => {
    btn.onclick = () => {
      document.getElementById(btn.dataset.close).classList.add('hidden');
      if (pollTimer) clearInterval(pollTimer);
    };
  });
  // 点击弹窗遮罩背景关闭（单手操作更顺手）
  document.querySelectorAll('.modal').forEach(modalEl => {
    if (modalEl.id === 'imgLightbox') return;
    modalEl.addEventListener('click', (e) => {
      if (e.target === modalEl) {
        modalEl.classList.add('hidden');
        if (modalEl.id === 'paymentModal' && pollTimer) clearInterval(pollTimer);
      }
    });
  });

  document.getElementById('authForm').onsubmit = handleAuthSubmit;
  document.getElementById('sendCodeBtn').onclick = sendEmailCode;
  document.getElementById('logout').onclick = () => {
    localStorage.removeItem('tvbox_token');
    localStorage.removeItem(USER_CACHE_KEY);
    document.documentElement.removeAttribute('data-authed');
    location.reload();
  };

  document.querySelectorAll('[data-copy-id]').forEach(btn => {
    btn.onclick = () => copyText(document.getElementById(btn.dataset.copyId).textContent, btn);
  });

  // 安装中心子标签切换（下载 / 视频教程 / 图文步骤）
  document.querySelectorAll('#installSubTabs .seg-btn').forEach(btn => {
    btn.onclick = () => switchInstallSubTab(btn.dataset.subtab);
  });

  document.getElementById('closeAnnouncementBtn')?.addEventListener('click', () => {
    document.getElementById('globalAnnouncementBar')?.classList.add('hidden');
  });
  document.getElementById('liveNextSourceBtn')?.addEventListener('click', switchNextLiveSource);
  document.getElementById('closeVodModalBtn')?.addEventListener('click', closeVodModal);
  document.getElementById('shareVodBtn')?.addEventListener('click', shareCurrentVodMovie);
  document.getElementById('vodCastBtn')?.addEventListener('click', triggerVodCastToTv);
  document.getElementById('vodPrevEpBtn')?.addEventListener('click', () => stepVodEpisode(-1));
  document.getElementById('vodNextEpBtn')?.addEventListener('click', () => stepVodEpisode(1));
  initCustomVodPlayer();
  document.getElementById('toggleVodHistoryBtn')?.addEventListener('click', () => {
    const panel = document.getElementById('vodHistoryPanel');
    if (panel) {
      panel.classList.toggle('hidden');
      if (!panel.classList.contains('hidden')) renderVodHistoryPanel();
    }
  });
  document.getElementById('clearVodHistoryBtn')?.addEventListener('click', () => {
    if (!confirm('确认清空所有设备的最近播放历史记录？')) return;
    localStorage.removeItem(VOD_HISTORY_KEY);
    renderVodHistoryPanel();
    syncVodHistoryToCloud(null, true);
    showToast('已清空多端播放历史');
  });
  document.querySelectorAll('#vodSearchTypeTabs .seg-btn').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('#vodSearchTypeTabs .seg-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      vodSearchTypeFilter = btn.dataset.stype || 'feature';
      vodSearchShownCount = vodSearchPageSize;
      renderVodHotGrid();
    };
  });
  document.getElementById('vodConvertCtaBtn')?.addEventListener('click', () => {
    closeVodModal();
    switchView('home');
    document.getElementById('plansAnchor')?.scrollIntoView({ behavior: 'smooth' });
  });
  document.getElementById('vodConvertCloseBtn')?.addEventListener('click', () => {
    vodConvertDismissed = true;
    document.getElementById('vodConvertBar')?.classList.add('hidden');
  });
  document.getElementById('vodSearchForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    runVodSearch();
  });
  document.getElementById('vodSearchResetBtn')?.addEventListener('click', exitVodSearchMode);
  document.getElementById('vodLoadMoreBtn')?.addEventListener('click', loadMoreVodSearchResults);
  document.getElementById('toggleLiveCustomBtn')?.addEventListener('click', toggleLiveCustomEditor);
  document.getElementById('liveCustomAuthBtn')?.addEventListener('click', () => {
    if (!currentUser) openAuthModal(false);
    else switchView('home');
  });
  document.getElementById('addCustomLiveGroupBtn')?.addEventListener('click', addCustomLiveGroup);
  document.getElementById('resetCustomLiveBtn')?.addEventListener('click', resetCustomLiveConfig);
  document.getElementById('saveCustomLiveBtn')?.addEventListener('click', saveCustomLiveConfig);
  document.getElementById('vodLimitActionBtn')?.addEventListener('click', () => {
    closeVodModal();
    if (currentUser) switchView('home');
    else openAuthModal(true);
  });

  // 会员活动明细筛选切换
  document.querySelectorAll('#mineActivityTabs .seg-btn').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('#mineActivityTabs .seg-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentActivityFilter = btn.dataset.act || 'all';
      renderMineActivities();
    };
  });

  // 套餐分类切换
  document.querySelectorAll('#planCategoryTabs .seg-btn').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('#planCategoryTabs .seg-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentPlanCategory = btn.dataset.cat;
      renderDynamicPlans();
    };
  });

  // 频道监测筛选
  document.querySelectorAll('.ch-grp-btn').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('.ch-grp-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentSummaryGroup = btn.dataset.group;
      renderChannelSummaryList();
    };
  });
  document.getElementById('channelSearch')?.addEventListener('input', renderChannelSummaryList);

  // 路线排序同步 & 双端视图切换 & 安装大全搜索筛选
  document.getElementById('saveCustomOrder')?.addEventListener('click', saveCustomOrder);
  document.getElementById('reprobeLatencyBtn')?.addEventListener('click', () => scheduleSilentSiteCalibration(true));
  document.querySelectorAll('#siteRankViewTabs .seg-btn').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('#siteRankViewTabs .seg-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      activeSiteRankView = btn.dataset.rview || 'web';
      renderSiteList();
    };
  });
  document.getElementById('brandGuideSearch')?.addEventListener('input', filterBrandGuides);
  document.querySelectorAll('#brandCatTabs .seg-btn').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('#brandCatTabs .seg-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      filterBrandGuides();
    };
  });
  ['optTagRank', 'optShowSpeed'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', () => {
      renderSiteList();
      renderVodLinePillsOnly();
      persistPersonalVodState();
      autoSyncUserOrderQuietly();
    });
  });

  // 支付与优惠码
  document.getElementById('verifyCouponBtn').onclick = verifyCoupon;
  document.querySelectorAll('.qr-tab').forEach(tab => {
    tab.onclick = () => {
      document.querySelectorAll('.qr-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      selectedPayMethod = tab.dataset.pay;
      updatePaymentQrDisplay();
    };
  });
  document.getElementById('saveQrBtn')?.addEventListener('click', saveCurrentQrToAlbum);
  document.getElementById('submitSurveyBtn')?.addEventListener('click', submitUserSurvey);
  document.getElementById('startGroupBuyBtn')?.addEventListener('click', startMyGroupBuy);
  document.getElementById('submitOrderBtn').onclick = submitOrder;
  document.getElementById('guestSwitchToLogin')?.addEventListener('click', (e) => {
    e.preventDefault();
    document.getElementById('paymentModal').classList.add('hidden');
    openAuthModal(false);
  });
  document.getElementById('openChangePwdBtn')?.addEventListener('click', () => {
    document.getElementById('chgOldPwd').value = '';
    document.getElementById('chgNewPwd').value = '';
    document.getElementById('chgNewPwd2').value = '';
    document.getElementById('changePwdMsg').textContent = '';
    document.getElementById('changePwdModal').classList.remove('hidden');
  });
  document.getElementById('confirmChangePwdBtn')?.addEventListener('click', submitChangePassword);
  document.getElementById('guestSuccessDoneBtn')?.addEventListener('click', () => {
    document.getElementById('guestSuccessModal').classList.add('hidden');
    switchView('mine');
  });

  // 工单入口
  const openTicketOrAuth = () => {
    if (!localStorage.getItem('tvbox_token')) {
      showToast('请先登录后再提交客服工单');
      openAuthModal(false);
      return;
    }
    document.getElementById('ticketSubject').value = '';
    document.getElementById('ticketContent').value = '';
    document.getElementById('ticketMsg').textContent = '';
    document.getElementById('ticketModal').classList.remove('hidden');
  };
  document.getElementById('openTicketModalBtn').onclick = openTicketOrAuth;
  document.querySelectorAll('[data-open-ticket]').forEach(btn => { btn.onclick = openTicketOrAuth; });
  document.getElementById('submitTicketBtn').onclick = submitTicket;
  document.getElementById('submitOnsiteBtn')?.addEventListener('click', submitOnsiteBooking);
  document.getElementById('submitBarterBtn')?.addEventListener('click', submitBarterRequest);
  document.getElementById('userTicketSelectAll')?.addEventListener('change', (e) => {
    document.querySelectorAll('.user-tk-cb').forEach(cb => { cb.checked = e.target.checked; });
  });
  document.getElementById('batchDeleteUserTicketsBtn')?.addEventListener('click', batchDeleteUserTickets);
}

// ================= 动态加载站点配置、动态套餐、早鸟折扣与点播站 =================
async function loadPublicConfigAndSites() {
  try {
    const r = await fetch(API_BASE + '/api/public-config');
    if (r.ok) {
      const cfg = await r.json();
      if (cfg.freeLiveUrl) {
        const el = document.getElementById('freeLiveUrl');
        if (el) el.textContent = cfg.freeLiveUrl;
      }
      if (cfg.freeLiveChannels) {
        renderFreeChannelsPreview(cfg.freeLiveChannels);
      }
      if (cfg.trialDays !== undefined && cfg.trialDays !== null) {
        currentTrialDays = Number(cfg.trialDays);
        document.querySelectorAll('.js-trial-days').forEach(el => { el.textContent = String(currentTrialDays); });
      }
      if (cfg.vodSiteCount !== undefined) {
        currentVodCount = Number(cfg.vodSiteCount);
        document.querySelectorAll('.js-vod-count').forEach(el => { el.textContent = String(currentVodCount); });
        const mv = document.getElementById('mineVodCount');
        if (mv) mv.textContent = currentVodCount + ' 条';
      }
      if (cfg.liveChannelCount !== undefined) {
        currentLiveCount = Number(cfg.liveChannelCount);
        document.querySelectorAll('.js-live-count').forEach(el => { el.textContent = String(currentLiveCount); });
      }
      if (cfg.onsitePrice !== undefined) {
        currentOnsitePrice = Number(cfg.onsitePrice);
        document.querySelectorAll('.onsite-price-txt').forEach(el => { el.textContent = '¥' + currentOnsitePrice; });
      }
      if (cfg.couponsEnabled !== undefined) {
        couponsEnabled = Boolean(cfg.couponsEnabled);
        document.getElementById('couponSectionWrap')?.classList.toggle('hidden', !couponsEnabled);
      }
      if (Array.isArray(cfg.plans)) {
        const cleanPlanTxt = (s) => String(s || '').replace(/4K/gi, '高清').replace(/全能/g, '点播直播').replace(/高清高清/g, '高清');
        dynamicPlans = cfg.plans.map(p => ({
          ...p,
          name: cleanPlanTxt(p.name),
          tag: cleanPlanTxt(p.tag),
          desc: cleanPlanTxt(p.desc).replace(/\b\d+\s*站/g, `${currentVodCount}站`).replace(/\b\d+\s*台/g, `${currentLiveCount}台`)
        }));
      }
      if (cfg.flipCard) flipCardConfig = cfg.flipCard;
      renderFlipCardBanner();
      renderDynamicPlans();
      loadFlipCardStatus();

      renderApkDownloads(cfg.apkDownloads || []);
      if (cfg.downloadNote) {
        const noteEl = document.getElementById('downloadNoteText');
        if (noteEl) noteEl.textContent = '💡 ' + cfg.downloadNote;
      }
      if (cfg.vodDefaultSkipIntro !== undefined) {
        const sIntro = parseVodTimeInput(cfg.vodDefaultSkipIntro);
        if (sIntro >= 0) defaultVodSkipIntroSec = sIntro;
      }
      if (cfg.vodDefaultSkipOutro !== undefined) {
        const sOutro = parseVodTimeInput(cfg.vodDefaultSkipOutro);
        if (sOutro >= 0) defaultVodSkipOutroSec = sOutro;
      }
      syncVodSkipButtonsUI();
      if (cfg.phoneRegisterActive !== undefined) phoneRegisterActive = Boolean(cfg.phoneRegisterActive);
      if (cfg.phoneRegisterDeadline !== undefined) phoneRegisterDeadline = String(cfg.phoneRegisterDeadline || '');
      if (cfg.phoneRegisterRequireWho !== undefined) phoneRegisterRequireWho = Boolean(cfg.phoneRegisterRequireWho);
      if (cfg.phoneRegisterWhoPlaceholder) phoneRegisterWhoPlaceholder = String(cfg.phoneRegisterWhoPlaceholder);
      if (cfg.phoneRegisterApprovalMode) phoneRegisterApprovalMode = String(cfg.phoneRegisterApprovalMode);
      renderTutorialGuide(cfg.tutorialSteps || [], cfg.tutorialVideoDesc || '');
      if (cfg.announcementEnabled && cfg.announcementText) {
        const bar = document.getElementById('globalAnnouncementBar');
        const txt = document.getElementById('globalAnnouncementText');
        if (bar && txt) { txt.textContent = cfg.announcementText; bar.classList.remove('hidden'); }
      }
      if (cfg.inviteRewardPercent !== undefined) {
        inviteRewardPercent = Number(cfg.inviteRewardPercent);
        const pEl = document.getElementById('inviteRewardPctTxt');
        if (pEl) pEl.textContent = String(inviteRewardPercent);
      }
      if (cfg.vodWebFreeOpen !== undefined) {
        vodWebFreeOpen = cfg.vodWebFreeOpen !== false;
      }
      if (cfg.vodPreviewMinutes !== undefined) {
        vodPreviewMinutes = vodWebFreeOpen ? 0 : Number(cfg.vodPreviewMinutes);
      }
      if (cfg.vodDailyFreeLimit !== undefined) {
        vodDailyFreeLimit = vodWebFreeOpen ? 0 : Number(cfg.vodDailyFreeLimit);
      }
      const barterOff = cfg.barterEnabled === false;
      const barterBanner = document.getElementById('homeBarterBanner');
      if (barterBanner && cfg.barterEnabled !== undefined) {
        barterBanner.classList.toggle('hidden', barterOff);
      }
      const vodHeroBarterBtn = document.getElementById('vodHeroBarterBtn');
      if (vodHeroBarterBtn && cfg.barterEnabled !== undefined) {
        vodHeroBarterBtn.classList.toggle('hidden', barterOff);
      }
      if (cfg.barterTitle) {
        const btTitleEl = document.getElementById('homeBarterTitle');
        if (btTitleEl) btTitleEl.textContent = cfg.barterTitle;
      }
      if (cfg.barterDesc) {
        const btDescEl = document.getElementById('homeBarterDesc');
        if (btDescEl) btDescEl.textContent = cfg.barterDesc;
      }
      const searchInpCfg = document.getElementById('vodSearchInput');
      if (searchInpCfg) {
        searchInpCfg.placeholder = vodWebFreeOpen ? '搜电影/剧集/短剧（免费直看）...' : '搜电影/剧集/短剧（登录后可用）...';
      }
      if (cfg.vodHistoryLimit !== undefined) {
        vodHistoryLimit = Math.max(1, Math.min(100, Number(cfg.vodHistoryLimit) || 10));
        const hlLbl = document.getElementById('vodHistoryLimitLabel');
        if (hlLbl) hlLbl.textContent = String(vodHistoryLimit);
        renderVodHistoryPanel();
      }
      if (cfg.tokenChangeDays !== undefined) {
        tokenChangeDays = Number(cfg.tokenChangeDays);
      }
      if (cfg.ipLimit24h !== undefined) {
        ipLimit24h = Number(cfg.ipLimit24h);
      }
      if (cfg.ipBanDays !== undefined) {
        ipBanDays = Number(cfg.ipBanDays);
      }
      updateIpRuleTexts();
      if (cfg.webLiveMaxChannels !== undefined) {
        webLiveMaxChannels = Number(cfg.webLiveMaxChannels);
      }
      if (cfg.webLiveMaxCctv !== undefined) {
        webLiveMaxCctv = Number(cfg.webLiveMaxCctv);
      }
      if (cfg.webLiveMaxSatellite !== undefined) {
        webLiveMaxSatellite = Number(cfg.webLiveMaxSatellite);
      }
      if (cfg.siteIconUrl) {
        applySiteIcon(cfg.siteIconUrl);
      }
      if (cfg.wechatQrUrl && /^https?:\/\//i.test(cfg.wechatQrUrl)) wechatQrUrl = cfg.wechatQrUrl;
      if (cfg.alipayQrUrl && /^https?:\/\//i.test(cfg.alipayQrUrl)) alipayQrUrl = cfg.alipayQrUrl;
      if (cfg.alipayPayLink && /^https?:\/\//i.test(cfg.alipayPayLink)) alipayPayLink = cfg.alipayPayLink;
      surveyEnabled = cfg.surveyEnabled !== false;
      surveyRewardDays = Number(cfg.surveyRewardDays ?? 5);
      groupbuyEnabled = cfg.groupbuyEnabled !== false;
      groupbuySize = Number(cfg.groupbuySize ?? 5);
      groupbuyRewardType = cfg.groupbuyRewardType || 'days_pct';
      groupbuyDiscountPercent = Number(cfg.groupbuyDiscountPercent ?? 85);
      groupbuyBonusPercent = Number(cfg.groupbuyBonusPercent ?? 15);
      groupbuyLeaderBonusPercent = Number(cfg.groupbuyLeaderBonusPercent ?? 100);
      const srEl = document.getElementById('surveyRewardTxt'); if (srEl) srEl.textContent = String(surveyRewardDays);
      const gsEl = document.getElementById('gbSizeTxt'); if (gsEl) gsEl.textContent = String(groupbuySize);
      const ruleEl = document.getElementById('gbRuleDesc');
      if (ruleEl) {
        const needFriends = Math.max(1, groupbuySize - 1);
        const zhe = (groupbuyDiscountPercent / 10).toFixed(1).replace(/\.0$/, '');
        const memberPerk = groupbuyRewardType === 'discount'
          ? `购买同款或更贵套餐立享 <b>${zhe} 折优惠</b>`
          : `购买同款或更贵套餐立赠所购套餐 <b>${groupbuyBonusPercent}% 时长</b>`;
        const leaderTxt = groupbuyLeaderBonusPercent === 100 ? '免费得开团套餐' : `获赠同款套餐 ${groupbuyLeaderBonusPercent}% 时长`;
        ruleEl.innerHTML = `选择任意套餐开团，好友通过您的链接${memberPerk}；满 <b>${needFriends}</b> 位好友参团，团长<b>${leaderTxt}</b>！`;
      }
      const gbSel = document.getElementById('gbPlanSelect');
      if (gbSel && dynamicPlans.length > 0) {
        const prevGbVal = gbSel.value;
        gbSel.innerHTML = dynamicPlans.map(p => `<option value="${escapeHtml(p.code)}">${escapeHtml(p.name)}（¥${p.effectivePrice}）</option>`).join('');
        const defaultAnnual = dynamicPlans.find(p => p.code === 'combo_365' || String(p.name || '').includes('点播直播全年包'))
          || dynamicPlans.find(p => p.featured)
          || dynamicPlans[0];
        if (currentUser?.groupbuy?.planCode && dynamicPlans.some(p => p.code === currentUser.groupbuy.planCode)) {
          gbSel.value = currentUser.groupbuy.planCode;
        } else if (prevGbVal && dynamicPlans.some(p => p.code === prevGbVal)) {
          gbSel.value = prevGbVal;
        } else if (defaultAnnual) {
          gbSel.value = defaultAnnual.code;
        }
      }
      updatePaymentQrDisplay();
      updateVodPreviewRuleText();
      updateWebLiveSubtitle();
      const showOnsite = cfg.onsiteEnabled !== false;
      ['homeOnsiteBanner', 'guideOnsiteCard'].forEach(id => {
        document.getElementById(id)?.classList.toggle('hidden', !showOnsite);
      });
      if (cfg.onsiteTitle) {
        ['homeOnsiteTitle', 'guideOnsiteTitle'].forEach(id => { const el = document.getElementById(id); if (el) el.textContent = cfg.onsiteTitle; });
      }
      if (cfg.onsiteDesc) {
        ['homeOnsiteDesc', 'guideOnsiteDesc'].forEach(id => { const el = document.getElementById(id); if (el) el.textContent = cfg.onsiteDesc; });
      }
    }
  } catch (e) {}

  try {
    const tok2 = localStorage.getItem('tvbox_token');
    const r2 = await fetch(API_BASE + '/api/vod-sites', tok2 ? { headers: { 'Authorization': 'Bearer ' + tok2 } } : {});
    if (r2.ok) {
      const d = await r2.json();
      if (Array.isArray(d.sites) && d.sites.length > 0) {
        currentSites = d.sites.map((s, i) => ({
          key: s.key,
          rawKey: s.rawKey || stripSiteKeyMaskClient(s.key),
          name: s.name,
          defaultRank: Number(s.defaultRank || (i + 1)),
          healthScore: Number(s.healthScore || 0)
        }));
        hydratePersonalVodState();
        currentVodCount = currentSites.length;
        document.querySelectorAll('.js-vod-count').forEach(el => { el.textContent = String(currentVodCount); });
        const mv = document.getElementById('mineVodCount'); if (mv) mv.textContent = currentVodCount + ' 条';
        renderSiteList();
        if (document.getElementById('view-vod')?.classList.contains('active')) {
          scheduleSilentSiteCalibration(false);
        }
      }
    }
  } catch (e) {}
}

function renderFreeRegPromoBanner() {}

async function loadFlipCardStatus() {
  try {
    const tok = localStorage.getItem('tvbox_token');
    const headers = deviceHeaders(tok ? { 'Authorization': 'Bearer ' + tok } : {});
    const r = await fetch(API_BASE + '/api/flip-card/status', { headers });
    if (!r.ok) return;
    const data = await r.json();
    if (data.config) flipCardConfig = data.config;
    flipCardPendingOrders = Array.isArray(data.pendingOrders) ? data.pendingOrders : [];
    flipCardHistory = Array.isArray(data.history) ? data.history : [];
    flipCardLatestDraw = data.latestDraw || flipCardHistory[0] || null;
    if (flipCardPendingOrders.length > 0 && !flipCardPendingOrders.some(o => o.orderNo === flipCardActiveOrderNo)) {
      flipCardActiveOrderNo = flipCardPendingOrders[0].orderNo;
    }
    renderFlipCardBanner();
    renderDynamicPlans();
    try {
      const sp = new URLSearchParams(location.search);
      if (sp.get('flip') === '1' && flipCardConfig && flipCardConfig.active) {
        sp.delete('flip');
        const u = new URL(location.href);
        u.searchParams.delete('flip');
        history.replaceState(null, '', u.pathname + (u.search ? u.search : ''));
        openFlipCardModal();
      }
    } catch (e) {}
  } catch (e) {}
}

function getLotteryPrizeTierClient(percent) {
  const p = Number(percent || 10);
  if (p >= 100) return { tier: '特等奖', badge: '👑 特等奖', tag: '买一送一', cls: 'tier-top' };
  if (p >= 70) return { tier: '超级大奖', badge: '🔥 超级大奖', tag: `套餐${p}%`, cls: 'tier-super' };
  if (p >= 50) return { tier: '大奖', badge: '🎁 大奖', tag: `套餐${p}%`, cls: 'tier-big' };
  if (p >= 30) return { tier: '中奖', badge: '🎉 中奖', tag: `套餐${p}%`, cls: 'tier-mid' };
  return { tier: '小奖', badge: '✨ 小奖', tag: `套餐${p}%`, cls: 'tier-sm' };
}

function calcBonusDaysForPct(baseDays, pct) {
  const bd = Math.max(1, Number(baseDays || 30));
  return Math.max(1, Math.round((bd * Number(pct || 10)) / 100));
}

function renderFreeChannelsPreview(info) {
  const box = document.getElementById('freeChannelsPreview');
  const tagEl = document.getElementById('freeChCountTag');
  if (!box) return;
  const groups = Array.isArray(info?.groups) ? info.groups : [];
  const total = Number(info?.totalChannels || 0);
  if (total <= 0 || groups.length === 0) {
    box.classList.add('hidden');
    return;
  }
  if (tagEl) tagEl.textContent = `免费 ${total} 台 · 免注册`;
  box.classList.remove('hidden');
  box.innerHTML = `
    <div class="free-ch-title">📺 包含频道（共 ${total} 台 · 优选高源）：</div>
    <div class="free-ch-chips">
      ${groups.flatMap(g => {
        const isCctv = String(g.name || '').includes('央视');
        return (g.channels || []).map(ch =>
          `<span class="free-ch-chip ${isCctv ? 'cctv' : 'sat'}">${escapeHtml(ch)}</span>`
        );
      }).join('')}
    </div>
  `;
}

function getLotteryDisplayTitle(rawTitle) {
  const t = String(rawTitle || '').trim();
  if (!t || /翻牌|叠加折扣|购套餐送抽奖/.test(t)) return '订购抽大奖';
  return t;
}

function renderFlipCardBanner() {
  const wrap = document.getElementById('flipCardBanner');
  const mineCard = document.getElementById('mineFlipChanceCard');
  const fc = flipCardConfig;
  const availCnt = (fc && fc.active) ? flipCardPendingOrders.length : 0;
  const latest = flipCardLatestDraw;

  if (mineCard) {
    if (fc && fc.active && availCnt > 0 && currentUser) {
      const firstOrd = flipCardPendingOrders[0];
      mineCard.classList.remove('hidden');
      const mt = document.getElementById('mineFlipTitle');
      const ms = document.getElementById('mineFlipSub');
      if (mt) mt.textContent = `您有 ${availCnt} 次抽奖机会待使用！`;
      if (ms) ms.innerHTML = `「<b>${escapeHtml(firstOrd.planName)}</b>」100%中奖，最高再送 <b>${firstOrd.maxDays} 天</b>（买一送一）`;
    } else {
      mineCard.classList.add('hidden');
    }
  }

  if (!wrap) return;
  if (!fc || (!fc.active && !latest)) {
    wrap.classList.add('hidden');
    return;
  }
  wrap.classList.remove('hidden');
  const titleEl = document.getElementById('fcBannerTitle');
  const subEl = document.getElementById('fcBannerSub');
  const actBtn = document.getElementById('fcBannerActionBtn');
  const posterBtn = document.getElementById('fcBannerPosterBtn');
  const shareBtn = document.getElementById('fcBannerShareBtn');

  if (availCnt > 0) {
    const ord = flipCardPendingOrders[0];
    if (titleEl) titleEl.textContent = `🎉 您有 ${availCnt} 次抽奖机会待使用！`;
    if (subEl) subEl.innerHTML = `「<b>${escapeHtml(ord.planName)}</b>」100%中奖，最高送 <b>${ord.maxDays} 天</b>秒到账`;
    if (actBtn) {
      actBtn.textContent = '🎁 立即抽奖';
      actBtn.onclick = () => openFlipCardModal();
    }
    posterBtn?.classList.toggle('hidden', !latest);
    shareBtn?.classList.toggle('hidden', !latest);
  } else if (latest) {
    const ti = getLotteryPrizeTierClient(latest.winPercent);
    if (titleEl) titleEl.textContent = getLotteryDisplayTitle(fc.title);
    if (subEl) subEl.innerHTML = `🎊 上次抽中 <b>${ti.badge} · 送${latest.bonusDisplayDays}天</b>（套餐${latest.winPercent}%），再买可继续抽！`;
    if (actBtn) {
      actBtn.textContent = '🛒 再买再抽';
      actBtn.onclick = () => goBuyPlanFromFlip();
    }
    posterBtn?.classList.remove('hidden');
    shareBtn?.classList.remove('hidden');
  } else {
    if (titleEl) titleEl.textContent = getLotteryDisplayTitle(fc.title);
    if (subEl) subEl.innerHTML = `限时：买1单送<b>1次抽奖</b> · 100%中奖 · 最高买一送一`;
    if (actBtn) {
      actBtn.textContent = '🎁 查看奖项';
      actBtn.onclick = () => openFlipCardModal();
    }
    posterBtn?.classList.add('hidden');
    shareBtn?.classList.add('hidden');
  }
}

function renderDynamicPlans() {
  const grid = document.getElementById('dynamicPlansGrid');
  if (!grid) return;
  const catRank = { combo: 1, vod: 2, live: 3 };
  const list = dynamicPlans
    .filter(p => currentPlanCategory === 'all' || p.category === currentPlanCategory)
    .sort((a, b) => (catRank[a.category] || 9) - (catRank[b.category] || 9) || Number(a.sort || 99) - Number(b.sort || 99));
  if (list.length === 0) {
    grid.innerHTML = '<div class="card muted-sm" style="text-align:center;">该分类暂无上架套餐</div>';
    return;
  }

  const fc = flipCardConfig;
  const fcActive = Boolean(fc && fc.active);
  const fcTargets = Array.isArray(fc?.targetPlans) ? fc.targetPlans : [];

  grid.innerHTML = list.map(p => {
    const displayPrice = p.originalPrice;
    const eligibleFlip = fcActive && (fcTargets.length === 0 || fcTargets.includes(p.code));
    const chips = [];
    if (p.vodDays > 0) chips.push(`🎬 点播 ${p.vodDays} 天`);
    if (p.liveDays > 0) chips.push(`📡 直播 ${p.liveDays} 天`);
    return `
      <article class="plan-card ${p.featured ? 'featured' : ''}">
        <div>
          <div class="plan-top">
            <div class="plan-name">${escapeHtml(p.name)}</div>
            ${p.tag ? `<span class="plan-tag">${escapeHtml(p.tag)}</span>` : ''}
          </div>
          <p class="muted-sm" style="margin:6px 0 10px;">${escapeHtml(p.desc || '')}</p>
          <div class="plan-meta-chips">${chips.map(c => `<span>${c}</span>`).join('')}</div>
        </div>
        <div>
          <div class="plan-price-row" style="margin-bottom:10px;">
            <span class="plan-price-now">¥${displayPrice}</span>
            ${eligibleFlip ? `<span class="plan-bonus-pill">🎁 送抽奖 · 最高买一送一</span>` : ''}
          </div>
          <button type="button" class="${p.featured ? 'btn-primary' : 'btn-secondary'} block" style="margin-top:0;" onclick="openBuyPlan('${escapeHtml(p.code)}')">立即开通</button>
        </div>
      </article>
    `;
  }).join('');
}

function openBuyPlan(planCode) {
  const p = dynamicPlans.find(x => x.code === planCode);
  if (!p) return;
  selectedPlan = p;
  appliedCoupon = null;
  const isGuest = !localStorage.getItem('tvbox_token');
  const guestBox = document.getElementById('guestBuySection');
  if (guestBox) {
    guestBox.classList.toggle('hidden', !isGuest);
    if (isGuest) {
      const refSaved = localStorage.getItem('tvbox_ref') || '';
      const invEl = document.getElementById('guestInviteCode');
      if (invEl && !invEl.value && refSaved) invEl.value = refSaved;
    }
  }
  document.getElementById('couponInput').value = '';
  document.getElementById('couponMsg').textContent = '';
  const gpEl = document.getElementById('guestPassword');
  if (gpEl) gpEl.value = '';
  document.getElementById('payLast6').value = '';
  document.getElementById('payStatusMsg').textContent = '';
  const subBtn = document.getElementById('submitOrderBtn');
  if (subBtn) {
    subBtn.disabled = false;
    subBtn.textContent = isGuest ? '我已完成支付，提交并自动建号' : '我已完成支付，提交审核';
  }
  updatePaymentQrDisplay();
  renderPaymentSummary();
  document.getElementById('paymentModal').classList.remove('hidden');
}

// ================= 实时频道汇总（同时更新首页 2x2 与频道页） =================
async function loadChannelSummary() {
  let data = null;
  try {
    const r = await fetch(API_BASE + '/api/channel-summary?_t=' + Date.now());
    if (r.ok) data = await r.json();
  } catch (e) {}
  if (!data) {
    try {
      const r2 = await fetch('./channel_summary.json?_t=' + Math.floor(Date.now() / 60000));
      if (r2.ok) data = await r2.json();
    } catch (e) {}
  }

  if (!data || !Array.isArray(data.channels)) {
    document.getElementById('summaryUpdatedAt').textContent = '等待首次工作流同步汇总数据';
    return;
  }

  const chText = `${data.total_channels || 0}/${data.total_targets || 49}`;
  const spdText = data.avg_speed_kbs ? `${(data.avg_speed_kbs / 1024).toFixed(1)} MB/s` : '-';

  document.getElementById('summaryUpdatedAt').textContent = `最近同步：${data.updated_at || data.date || '-'}`;
  ['kpiChannels', 'homeKpiCh'].forEach(id => { const e = document.getElementById(id); if (e) e.textContent = chText; });
  ['kpiStreams', 'homeKpiStreams'].forEach(id => { const e = document.getElementById(id); if (e) e.textContent = data.total_streams ?? '-'; });
  ['kpiHd', 'homeKpiHd'].forEach(id => { const e = document.getElementById(id); if (e) e.textContent = data.hd_streams ?? '-'; });
  ['kpiSpeed', 'homeKpiSpeed'].forEach(id => { const e = document.getElementById(id); if (e) e.textContent = spdText; });

  summaryChannels = data.channels;
  renderChannelSummaryList();
}

function renderChannelSummaryList() {
  const box = document.getElementById('channelListContainer');
  if (!box) return;
  const q = (document.getElementById('channelSearch')?.value || '').trim().toLowerCase();
  const filtered = summaryChannels.filter(item => {
    if (currentSummaryGroup !== 'all' && item.group !== currentSummaryGroup) return false;
    if (q && !item.channel.toLowerCase().includes(q)) return false;
    return true;
  });

  if (filtered.length === 0) {
    box.innerHTML = '<div class="muted-sm" style="text-align:center;padding:24px 0;">没有匹配的频道</div>';
    return;
  }

  box.innerHTML = filtered.map(r => {
    const cls = r.count >= 8 ? 'cnt-ok' : (r.count > 0 ? 'cnt-warn' : 'cnt-zero');
    return `
      <div class="ch-row-card">
        <div class="ch-row-main">
          <div class="ch-row-title">
            <span>${escapeHtml(r.channel)}</span>
            <span class="cnt-badge ${cls}">${r.count} 源</span>
          </div>
          <div class="ch-row-spec">${escapeHtml(r.spec || '--')}</div>
        </div>
        <div class="ch-row-right">
          <div class="ch-spd">${r.speed_kbs ? r.speed_kbs + ' KB/s' : '--'}</div>
          <div class="ch-ttfb">${r.ttfb_ms ? r.ttfb_ms + ' ms' : '--'}</div>
        </div>
      </div>
    `;
  }).join('');
}

// ================= 头像选择与云端保存 =================
function renderAvatarPicker() {
  const grid = document.getElementById('avatarGrid');
  if (!grid) return;
  const cur = currentUser?.avatar || localStorage.getItem('tvbox_avatar') || '🎬';
  grid.innerHTML = AVATAR_OPTIONS.map(a => `
    <button type="button" class="avatar-opt ${a.icon === cur ? 'selected' : ''}" onclick="selectAvatar('${a.icon}')">
      <span class="av-emo">${a.icon}</span>
      <span class="av-lbl">${a.label}</span>
    </button>
  `).join('');
}

function applyAvatarToUI(icon) {
  const safe = icon || '🎬';
  localStorage.setItem('tvbox_avatar', safe);
  const h = document.getElementById('headerAvatarIcon');
  const p = document.getElementById('profileAvatarIcon');
  const b = document.getElementById('bottomMineIcon');
  if (h) h.textContent = safe;
  if (p) p.textContent = safe;
  if (b && currentUser) b.textContent = safe;
}

async function selectAvatar(icon) {
  applyAvatarToUI(icon);
  if (currentUser) currentUser.avatar = icon;
  document.getElementById('avatarModal').classList.add('hidden');
  const token = localStorage.getItem('tvbox_token');
  if (!token) return;
  try {
    await fetch(API_BASE + '/api/profile/avatar', {
      method: 'POST',
      headers: deviceHeaders({ 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token }),
      body: JSON.stringify({ avatar: icon })
    });
    showToast('头像已更新 ' + icon);
  } catch (e) {}
}

// ================= 认证与个人中心 =================
function switchRegisterMethod(method) {
  const allowPhone = Boolean(phoneRegisterActive);
  currentRegisterMethod = (method === 'phone' && allowPhone) ? 'phone' : 'email';
  const accLbl = document.getElementById('authAccountLabel');
  const accInp = document.getElementById('authAccountInput');
  const whoRow = document.getElementById('whoRow');
  const whoInp = document.getElementById('registerWho');
  const whoLbl = document.getElementById('registerWhoLabel');
  const emailVerifyWrap = document.getElementById('emailVerifyWrap');
  const tabPhone = document.getElementById('regTabPhone');
  const tabEmail = document.getElementById('regTabEmail');
  const dlTip = document.getElementById('phoneRegDeadlineTip');
  const submitBtn = document.getElementById('authSubmitBtn');

  tabPhone?.classList.toggle('active', currentRegisterMethod === 'phone');
  tabEmail?.classList.toggle('active', currentRegisterMethod === 'email');

  if (currentRegisterMethod === 'phone') {
    if (accLbl) accLbl.textContent = '手机号码（作为登录账号）';
    if (accInp) { accInp.type = 'tel'; accInp.maxLength = 11; accInp.placeholder = '请输入 11 位手机号'; accInp.value = ''; }
    emailVerifyWrap?.classList.add('hidden');
    whoRow?.classList.remove('hidden');
    if (whoInp) {
      whoInp.required = Boolean(phoneRegisterRequireWho);
      whoInp.placeholder = phoneRegisterWhoPlaceholder || '如：表哥张三 / 同事小李 / 朋友王五';
    }
    if (whoLbl) {
      whoLbl.textContent = phoneRegisterRequireWho
        ? '你是谁（必填 · 亲友核验）'
        : '你是谁（选填）';
    }
    if (dlTip) {
      if (phoneRegisterDeadline) {
        dlTip.textContent = `⏳ 手机注册限时至：${phoneRegisterDeadline.replace('T', ' ')}`;
        dlTip.classList.remove('hidden');
      } else {
        dlTip.classList.add('hidden');
      }
    }
    if (submitBtn) {
      submitBtn.textContent = phoneRegisterApprovalMode === 'auto_approve'
        ? `手机号注册 · 赠送 ${currentTrialDays} 天会员`
        : '提交手机注册（待审）';
    }
  } else {
    if (accLbl) accLbl.textContent = '常用邮箱';
    if (accInp) { accInp.type = 'email'; accInp.maxLength = 100; accInp.placeholder = '例如：123456@qq.com'; accInp.value = ''; }
    emailVerifyWrap?.classList.remove('hidden');
    whoRow?.classList.add('hidden');
    if (whoInp) whoInp.required = false;
    dlTip?.classList.add('hidden');
    if (submitBtn) submitBtn.textContent = `立即注册 · 赠送 ${currentTrialDays} 天会员`;
  }
}

function openAuthModal(registerMode) {
  isRegisterMode = registerMode;
  document.getElementById('authError').textContent = '';
  document.getElementById('emailCode').value = '';
  const whoInp = document.getElementById('registerWho');
  if (whoInp) whoInp.value = '';

  const accLbl = document.getElementById('authAccountLabel');
  const accInp = document.getElementById('authAccountInput');
  const regTabs = document.getElementById('authRegModeTabs');
  const whoRow = document.getElementById('whoRow');
  const dlTip = document.getElementById('phoneRegDeadlineTip');

  if (isRegisterMode) {
    document.getElementById('authTitle').textContent = `注册赠送 ${currentTrialDays} 天会员`;
    document.getElementById('authSubtitle')?.classList.add('hidden');
    document.getElementById('codeRow').classList.remove('hidden');
    regTabs?.classList.toggle('hidden', !phoneRegisterActive);
    // 默认邮箱注册，手机注册为辅
    switchRegisterMethod('email');
    document.getElementById('authSwitchText').textContent = '已有账号？';
    document.getElementById('switchAuth').textContent = '点击登录';
  } else {
    document.getElementById('authTitle').textContent = '会员登录';
    document.getElementById('authSubtitle').classList.add('hidden');
    document.getElementById('codeRow').classList.add('hidden');
    regTabs?.classList.add('hidden');
    whoRow?.classList.add('hidden');
    dlTip?.classList.add('hidden');
    if (whoInp) whoInp.required = false;
    if (accLbl) accLbl.textContent = '邮箱 或 手机号';
    if (accInp) { accInp.type = 'text'; accInp.maxLength = 100; accInp.placeholder = '请输入注册手机号或邮箱'; }
    document.getElementById('authSubmitBtn').textContent = '立即登录';
    document.getElementById('authSwitchText').textContent = '还没有账号？';
    document.getElementById('switchAuth').textContent = `注册赠送${currentTrialDays}天会员`;
  }
  document.getElementById('authModal').classList.remove('hidden');
}

async function sendEmailCode() {
  const email = document.querySelector('#authForm input[name="email"]').value.trim();
  const errEl = document.getElementById('authError');
  errEl.textContent = '';
  if (!email) { errEl.textContent = '请先填写邮箱地址'; return; }
  if (codeCooldown > 0) return;

  const btn = document.getElementById('sendCodeBtn');
  btn.disabled = true;
  btn.textContent = '发送中...';
  try {
    const res = await fetch(API_BASE + '/api/send-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });
    const data = await res.json();
    if (!res.ok) {
      errEl.textContent = data.error || '发送失败';
      btn.disabled = false;
      btn.textContent = '发送验证码';
      return;
    }
    if (codeTimer) clearInterval(codeTimer);
    codeCooldown = 60;
    btn.disabled = true;
    btn.textContent = `${codeCooldown}s 后重发`;
    codeTimer = setInterval(() => {
      codeCooldown--;
      if (codeCooldown <= 0) {
        clearInterval(codeTimer);
        codeTimer = null;
        codeCooldown = 0;
        btn.disabled = false;
        btn.textContent = '发送验证码';
      } else {
        btn.textContent = `${codeCooldown}s 后重发`;
      }
    }, 1000);
    showToast('验证码已发送！若收件箱未看到邮件，请检查「垃圾邮件 / 广告箱」。', 4000);
  } catch (e) {
    errEl.textContent = '网络请求失败，请稍后再试';
    btn.disabled = false;
    btn.textContent = '发送验证码';
  }
}

async function handleAuthSubmit(e) {
  e.preventDefault();
  const errEl = document.getElementById('authError');
  errEl.textContent = '';
  const fd = new FormData(e.target);
  const email = String(fd.get('email') || '').trim();
  const password = String(fd.get('password') || '');
  const code = String(fd.get('code') || '').trim();
  const who = String(fd.get('who') || '').trim();
  const inviteCode = (fd.get('inviteCode') || localStorage.getItem('tvbox_ref') || '').trim();

  const endpoint = isRegisterMode ? '/api/register' : '/api/login';
  let body;
  if (isRegisterMode && currentRegisterMethod === 'phone' && phoneRegisterActive) {
    if (!/^1[3-9]\d{9}$/.test(email)) {
      errEl.textContent = '请输入正确的 11 位手机号';
      return;
    }
    if (phoneRegisterRequireWho && !who) {
      errEl.textContent = '请填写「你是谁」，方便站长确认亲友身份并赠送时长';
      return;
    }
    body = { registerType: 'phone', phone: email, email, password, who, inviteCode };
  } else {
    body = isRegisterMode ? { registerType: 'email', email, password, code, inviteCode } : { email, password };
  }

  try {
    const res = await fetch(API_BASE + endpoint, {
      method: 'POST',
      headers: deviceHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(body)
    });
    const data = await res.json();
    if (!res.ok) { errEl.textContent = data.error || '操作失败'; return; }

    localStorage.setItem('tvbox_token', data.token);
    document.getElementById('authModal').classList.add('hidden');
    let loginToast = data.message || '登录成功！';
    if (!isRegisterMode && data.ip24hCount !== undefined) {
      const lim = Number(data.ipLimit24h ?? ipLimit24h);
      const bDays = Number(data.ipBanDays ?? ipBanDays);
      loginToast = lim > 0
        ? `登录成功！24h 设备：${data.ip24hCount}/${lim} 台（超限封禁${bDays > 0 ? bDays + '天' : '永久'}）`
        : `登录成功！24h 已用设备：${data.ip24hCount} 台`;
    }
    showToast(loginToast, 4200);
    await checkLoginState();
    switchView('mine');
  } catch (err) {
    errEl.textContent = '网络请求失败，请稍后再试';
  }
}

function hydrateCachedUserForToken() {
  const token = localStorage.getItem('tvbox_token');
  if (!token) {
    document.documentElement.removeAttribute('data-authed');
    return;
  }
  document.documentElement.setAttribute('data-authed', '1');
  try {
    const raw = localStorage.getItem(USER_CACHE_KEY);
    if (!raw) return;
    const cached = JSON.parse(raw);
    if (cached && cached.token === token && (Date.now() - Number(cached.cachedAt || 0) < 30 * 24 * 3600 * 1000)) {
      currentUser = cached;
      // 同步首帧立即渲染会员界面与专属订阅卡片，彻底消除关闭重开时的游客态闪现
      try {
        renderAccountDashboard(cached, [], []);
        updateVodPreviewRuleText();
      } catch (e) {}
    }
  } catch (e) {}
}

function saveCachedUserSummary(user) {
  if (!user || !user.token) return;
  try {
    localStorage.setItem(USER_CACHE_KEY, JSON.stringify({
      token: user.token,
      email: user.email,
      avatar: user.avatar || '🎬',
      vod_expire_at: Number(user.vod_expire_at || 0),
      live_expire_at: Number(user.live_expire_at || 0),
      is_admin_member: Boolean(user.is_admin_member),
      ip_24h_count: Number(user.ip_24h_count || 0),
      ip_limit_24h: Number(user.ip_limit_24h ?? ipLimit24h),
      ip_ban_days: Number(user.ip_ban_days ?? ipBanDays),
      allSubUrl: user.allSubUrl || `${API_BASE}/s/${user.token}`,
      vodSubUrl: user.vodSubUrl || `${API_BASE}/v/${user.token}`,
      liveSubUrl: user.liveSubUrl || `${API_BASE}/l/${user.token}`,
      invite_code: user.invite_code || '',
      cachedAt: Date.now()
    }));
  } catch (e) {}
}

async function checkLoginState() {
  const token = localStorage.getItem('tvbox_token');
  if (!token) {
    currentUser = null;
    document.documentElement.removeAttribute('data-authed');
    localStorage.removeItem(USER_CACHE_KEY);
    renderFreeRegPromoBanner();
    return;
  }
  try {
    const res = await fetch(API_BASE + '/api/me', { headers: deviceHeaders({ 'Authorization': 'Bearer ' + token }) });
    if (res.status === 401) {
      localStorage.removeItem('tvbox_token');
      localStorage.removeItem(USER_CACHE_KEY);
      document.documentElement.removeAttribute('data-authed');
      currentUser = null;
      renderFreeRegPromoBanner();
      return;
    }
    if (!res.ok) return;
    const data = await res.json();
    currentUser = data.user;
    saveCachedUserSummary(data.user);
    currentMemberActivities = data.activities || null;
    if (Array.isArray(data.vodHistory)) {
      mergeCloudVodHistory(data.vodHistory, true);
    }
    renderAccountDashboard(data.user, data.orders, data.tickets);
    loadFlipCardStatus();
    // 若点播播放器正在播放且刚刚确认了会员身份，立即解除游客倒计时/试看限制
    updateVodPreviewRuleText();
    if (isVodMemberActive()) {
      const timerBadge = document.getElementById('vodPreviewTimerBadge');
      if (timerBadge) {
        timerBadge.className = 'badge active';
        timerBadge.textContent = '👑 尊享会员 · 不限时';
      }
      document.getElementById('vodLimitOverlay')?.classList.add('hidden');
      document.getElementById('vodConvertBar')?.classList.add('hidden');
    }
  } catch (e) {}
}

function renderAccountDashboard(user, orders, tickets) {
  // 顶部栏隐藏长邮箱，改为紧凑头像图标；隐藏首页免费试用领取条
  document.getElementById('loginOpen').classList.add('hidden');
  document.getElementById('userAvatarBtn').classList.remove('hidden');
  document.documentElement.setAttribute('data-authed', '1');
  document.getElementById('heroGuestTrialBox')?.classList.add('hidden');
  document.getElementById('freeRegPromoBanner')?.classList.add('hidden');
  document.getElementById('mineGuestCard').classList.add('hidden');
  document.getElementById('mineAuthedWrap').classList.remove('hidden');

  const avatar = user.avatar || localStorage.getItem('tvbox_avatar') || '🎬';
  applyAvatarToUI(avatar);
  document.getElementById('profileEmailText').textContent = user.email;

  const now = Date.now();
  const vodActive = user.vod_expire_at > now;
  const liveActive = user.live_expire_at > now;

  const uIpCnt = Number(user.ip_24h_count ?? 0);
  const uIpLim = Number(user.ip_limit_24h ?? ipLimit24h);
  const uIpBan = Number(user.ip_ban_days ?? ipBanDays);
  const ipBadgeCls = (uIpLim > 0 && uIpCnt >= uIpLim) ? 'expired' : 'active';
  const ipBadgeHtml = uIpLim > 0
    ? `<span class="badge ${ipBadgeCls}" title="24h 活跃设备数/上限（按设备指纹统计），超限自动封禁${uIpBan > 0 ? uIpBan + '天' : '永久'}">📱 24h 设备: ${uIpCnt}/${uIpLim}</span>`
    : `<span class="badge active">📱 24h 设备: ${uIpCnt}</span>`;

  const isAdminMem = Boolean(user.is_admin_member);
  document.getElementById('profileBadges').innerHTML = isAdminMem
    ? `<span class="badge active">👑 管理员 · 无限制</span>
       <span class="badge active">点播: 永久</span>
       <span class="badge active">直播: 永久</span>`
    : `<span class="badge ${vodActive ? 'active' : 'expired'}">点播: ${vodActive ? '剩' + daysLeft(user.vod_expire_at) + '天' : '未开通'}</span>
       <span class="badge ${liveActive ? 'active' : 'expired'}">直播: ${liveActive ? '剩' + daysLeft(user.live_expire_at) + '天' : '免费版'}</span>
       ${ipBadgeHtml}`;

  const allUrl = user.allSubUrl || `${API_BASE}/s/${user.token}`;
  const vodUrl = user.vodSubUrl || `${API_BASE}/v/${user.token}`;
  const liveUrl = user.liveSubUrl || `${API_BASE}/l/${user.token}`;

  document.getElementById('accountInfo').innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
      <b>🚀 一键点播直播聚合地址</b>
      <span class="muted-sm" style="font-size:0.74rem;">直接填进 TVBox</span>
    </div>
    <div class="sub-url-box">
      <code class="sub-url-code">${allUrl}</code>
    </div>
    <div class="sub-btn-trio">
      <button type="button" class="btn-primary btn-sm-pad" onclick="copyText('${allUrl}', this)">📋 一键复制</button>
      <button type="button" class="btn-outline btn-sm-pad" onclick="openSubQrModal('${allUrl}', '一键点播直播聚合地址')">📱 扫码导入</button>
      <button type="button" class="btn-secondary btn-sm-pad" onclick="openCustomTokenModal()">✏️ 自定义地址</button>
    </div>
    <div style="margin-top:8px;">
      <button type="button" class="btn-outline btn-xs" onclick="copyElderGuide('${allUrl}')">👴 复制长辈极简配置指引（微信转发流程）</button>
    </div>
    <p class="muted-sm" style="margin-top:10px;">到期时间：点播 ${formatDate(user.vod_expire_at)} · 直播 ${formatDate(user.live_expire_at)}（仅限 TVBox 加载防泄露）</p>
    ${uIpLim > 0 ? `<p class="muted-sm" style="margin-top:4px;color:${uIpCnt >= uIpLim ? '#f87171' : 'var(--muted)'};">🛡️ 24h 活跃设备：<b>${uIpCnt} / ${uIpLim}</b> 台（订阅地址使用上限为 ${uIpLim}，请勿传播，超限封禁${uIpBan > 0 ? uIpBan + '天' : '永久'}）</p>` : ''}
    <details style="margin-top:12px;border-top:1px dashed var(--border);padding-top:10px;">
      <summary style="cursor:pointer;color:var(--muted);font-size:0.84rem;">展开独立点播 / 独立直播分离地址</summary>
      <div style="margin-top:10px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
          <span class="muted-sm">🎬 独立点播</span>
          <button type="button" class="btn-outline btn-xs" onclick="copyText('${vodUrl}', this)">复制</button>
        </div>
        <code class="inline-code" style="width:100%;">${vodUrl}</code>
      </div>
      <div style="margin-top:10px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
          <span class="muted-sm">📡 独立直播</span>
          <button type="button" class="btn-outline btn-xs" onclick="copyText('${liveUrl}', this)">复制</button>
        </div>
        <code class="inline-code" style="width:100%;">${liveUrl}</code>
      </div>
    </details>
  `;

  if (user.site_config || (user.site_order && user.site_order.length > 0)) {
    mergeCloudPersonalVodConfig(user.site_config || { order: user.site_order });
  }
  syncUserLiveCustomState(user);

  // 同步把专属订阅地址置顶渲染到「首页」最显目卡片
  const homeSubBadges = document.getElementById('homeSubBadges');
  const homeSubBody = document.getElementById('homeSubBody');
  if (homeSubBadges) {
    homeSubBadges.innerHTML = `<span class="badge ${vodActive ? 'active' : 'expired'}">点播:${vodActive ? '剩' + daysLeft(user.vod_expire_at) + '天' : '未开'}</span> <span class="badge ${liveActive ? 'active' : 'expired'}">直播:${liveActive ? '剩' + daysLeft(user.live_expire_at) + '天' : '免费'}</span>`;
  }
  if (homeSubBody) {
    homeSubBody.innerHTML = `
      <p class="muted-sm" style="margin:6px 0 10px;">填入 TVBox「配置地址」，点播直播自动更新。</p>
      <div class="sub-url-box">
        <code class="sub-url-code">${allUrl}</code>
      </div>
      <div class="sub-btn-trio">
        <button type="button" class="btn-primary btn-sm-pad" onclick="copyText('${allUrl}', this)">📋 一键复制</button>
        <button type="button" class="btn-outline btn-sm-pad" onclick="openSubQrModal('${allUrl}', '我的专属订阅地址')">📱 扫码导入</button>
        <button type="button" class="btn-secondary btn-sm-pad" onclick="openCustomTokenModal()">✏️ 自定义地址</button>
      </div>
    `;
  }

  // 渲染老带新邀请卡片
  const invCode = user.invite_code || user.token;
  const invUrl = `${location.origin}${location.pathname}?ref=${encodeURIComponent(invCode)}`;
  const invCodeEl = document.getElementById('myInviteUrlCode');
  const invStatsEl = document.getElementById('inviteStatsBadge');
  const invPctEl = document.getElementById('inviteRewardPctTxt');
  const invCopyBtn = document.getElementById('copyInviteUrlBtn');
  if (invCodeEl) invCodeEl.textContent = invUrl;
  const rewardPctNum = Number(user.invite_reward_percent ?? inviteRewardPercent ?? 10);
  if (invPctEl) invPctEl.textContent = String(rewardPctNum);
  const rewardDaysNum = rewardPctNum;
  const invStats = user.invite_stats || { count: 0, registeredCount: 0, totalDays: 0, records: [] };
  const invRecords = Array.isArray(invStats.records) ? invStats.records : [];
  const regCnt = Math.max(Number(invStats.registeredCount || 0), Number(invStats.count || 0), invRecords.length);
  const paidCnt = Number(invStats.count || 0);
  const totalGiftDays = Number(invStats.totalDays || 0);

  if (invStatsEl) {
    invStatsEl.textContent = regCnt > paidCnt
      ? `已邀 ${regCnt} 人（${paidCnt} 人已付）· 获赠 ${totalGiftDays} 天`
      : `已邀 ${paidCnt} 人 · 累计获赠 ${totalGiftDays} 天`;
  }
  if (invCopyBtn) invCopyBtn.onclick = () => {
    const trialDays = Number(currentTrialDays || 10);
    const rewardTxt = rewardPctNum > 0 ? `，订阅套餐双方各返 ${rewardPctNum}% 时长！` : '！';
    const invUrlPlain = invUrl.replace(/^https?:\/\//i, '');
    const msg = `📺 高清大片 + ${currentLiveCount}台央卫视直播，注册赠送${trialDays}天点播直播会员${rewardTxt}\n👉 ${invUrlPlain}\n（复制上方网址到手机浏览器打开）`;
    copyText(msg, invCopyBtn);
  };
  const invPosterBtn = document.getElementById('openInvitePosterBtn');
  if (invPosterBtn) {
    invPosterBtn.onclick = () => openInvitePosterModal({
      invUrl,
      invCode,
      rewardDays: rewardDaysNum
    });
  }

  // 受邀人自己的首单获赠提示
  const recNotice = document.getElementById('inviteReceivedNotice');
  if (recNotice) {
    const rcv = user.invite_received;
    if (rcv && rcv.bound) {
      recNotice.classList.remove('hidden', 'rewarded', 'pending');
      if (rcv.rewarded) {
        recNotice.classList.add('rewarded');
        const tStr = rcv.rewardedAt ? ` · ${formatDateTime(rcv.rewardedAt)}` : '';
        recNotice.innerHTML = `<span>🎉 <b>受邀返利已累计到账</b>：已获赠 <b>+${rcv.rewardDays || 0} 天</b>（每笔付费订单均享 ${rewardPctNum}% 时长返利）${tStr}</span>`;
      } else {
        recNotice.classList.add('pending');
        recNotice.innerHTML = `
          <span>🎁 <b>受邀返利已绑定</b>：每笔付费订单您与邀请人各返 <b>${rewardPctNum}% 时长</b>（如买1个月各得3天）！</span>
          <button type="button" class="btn-outline btn-xs" onclick="switchView('home')">去选套餐 →</button>
        `;
      }
    } else {
      recNotice.classList.add('hidden');
      recNotice.innerHTML = '';
    }
  }

  // 邀请人逐条邀请与获赠明细
  const detailsWrap = document.getElementById('inviteDetailsWrap');
  const detailsSum = document.getElementById('inviteDetailsSummary');
  const recordsList = document.getElementById('inviteRecordsList');
  if (detailsSum) {
    detailsSum.textContent = invRecords.length > 0
      ? `📋 邀请与获赠明细（${invRecords.length} 条记录 · 累计 +${totalGiftDays} 天）`
      : `📋 邀请与获赠明细（暂无记录）`;
  }
  if (detailsWrap) {
    detailsWrap.open = invRecords.length > 0;
  }
  if (recordsList) {
    if (invRecords.length > 0) {
      recordsList.innerHTML = invRecords.map(r => {
        const isRewarded = r.status === 'rewarded';
        const timeStr = isRewarded
          ? (r.rewardedAt ? `到账：${formatDateTime(r.rewardedAt)}` : '已到账')
          : (r.registeredAt ? `注册：${formatDateTime(r.registeredAt)}` : '已注册');
        const planTxt = isRewarded && r.planName ? ` · 开通「${escapeHtml(r.planName)}」` : '';
        const badgeHtml = isRewarded
          ? `<span class="invite-rec-badge rewarded">✅ +${Number(r.days || rewardDaysNum)} 天（点播+直播）</span>`
          : `<span class="invite-rec-badge pending">⏳ 已注册 · 待首单付费</span>`;
        return `
          <div class="invite-rec-row">
            <div class="invite-rec-left">
              <span class="invite-rec-email">${escapeHtml(r.emailMasked || '好友***')}</span>
              <span class="invite-rec-meta">${timeStr}${planTxt}</span>
            </div>
            <div class="invite-rec-right">${badgeHtml}</div>
          </div>`;
      }).join('');
    } else if (paidCnt > 0) {
      recordsList.innerHTML = `<p class="muted-sm" style="margin:4px 0 0;">历史已成功邀请 <b>${paidCnt}</b> 人，累计获赠 <b>+${totalGiftDays} 天</b>（此后新增邀请将逐条展示明细）。</p>`;
    } else {
      recordsList.innerHTML = `<p class="muted-sm" style="margin:4px 0 0;">暂无邀请记录，复制链接或生成专属海报发给好友，好友订阅套餐后双方各返 <b>${rewardPctNum}% 时长</b>（点播+直播）！</p>`;
    }
  }

  document.getElementById('surveyCard')?.classList.toggle('hidden', !surveyEnabled || Boolean(user.survey_done));
  const gbCard = document.getElementById('groupBuyCard');
  if (gbCard) {
    gbCard.classList.toggle('hidden', !groupbuyEnabled);
    if (user.groupbuy) renderMyGroupBuyBox(user.groupbuy);
  }
  document.getElementById('mineOrderCount').textContent = String((orders || []).length);
  document.getElementById('mineTicketCount').textContent = String((tickets || []).length);
  renderMineActivities();

  const ordersEl = document.getElementById('orders');
  if (orders && orders.length > 0) {
    const sm = { pending: '<span style="color:#f59e0b;">⏳ 审核中</span>', approved: '<span style="color:#10b981;">✅ 已开通(已叠加)</span>', rejected: '<span style="color:#ef4444;">❌ 已驳回</span>' };
    ordersEl.innerHTML = orders.map(o => `
      <div class="order-rich-card ${o.status}">
        <div class="order-rich-top">
          <span>${escapeHtml(o.plan_name)}</span>
          <span>${sm[o.status] || o.status}</span>
        </div>
        <div class="order-rich-meta">
          <span>实付 <b style="color:var(--accent);">¥${o.amount}</b>${o.coupon_code ? ' · 优惠: ' + escapeHtml(o.coupon_code) : ''}</span>
          <span>${escapeHtml(o.pay_method || '')} · 尾号 ${escapeHtml(o.pay_last6)}</span>
        </div>
        <div class="order-rich-meta">
          <span>单号：${escapeHtml(o.order_no)}</span>
          <span>${formatDateTime(o.created_at)}</span>
        </div>
      </div>
    `).join('');
  } else {
    ordersEl.innerHTML = '<div style="text-align:center;padding:18px 0;">暂无订单记录，去首页选择适合您的套餐吧</div>';
  }

  const tEl = document.getElementById('userTickets');
  if (tickets && tickets.length > 0) {
    const st = { open: '<span class="badge expired" style="background:rgba(245,158,11,0.18);color:#fbbf24;">待回复</span>', replied: '<span class="badge active">已回复</span>', closed: '<span class="badge" style="background:rgba(148,163,184,0.18);color:#94a3b8;">已关闭</span>' };
    tEl.innerHTML = tickets.map(t => `
      <div class="ticket-rich-card">
        <div class="ticket-head">
          <span style="display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <input type="checkbox" class="user-tk-cb" value="${escapeHtml(t.ticket_no)}" style="width:auto;margin:0;">
            <span class="core-pill vip" style="font-size:0.7rem;padding:2px 7px;">${escapeHtml(t.category)}</span>
            <b>${escapeHtml(t.subject)}</b>
          </span>
          <span style="display:inline-flex;align-items:center;gap:8px;">
            ${st[t.status] || t.status}
            <button type="button" class="btn-outline btn-xs" style="color:var(--danger);border-color:rgba(239,68,68,0.35);padding:2px 8px;" onclick="deleteUserTicket('${escapeHtml(t.ticket_no)}')">删除</button>
          </span>
        </div>
        <div class="muted-sm" style="font-size:0.74rem;margin-top:4px;">工单号：${escapeHtml(t.ticket_no)} · ${formatDateTime(t.created_at)}</div>
        <div class="ticket-user-bubble">${escapeHtml(t.content)}</div>
        ${t.admin_reply ? `<div class="ticket-admin-bubble"><b>🎧 客服回复</b>${t.replied_at ? ' (' + formatDateTime(t.replied_at) + ')' : ''}：<br>${escapeHtml(t.admin_reply)}</div>` : ''}
      </div>
    `).join('');
  } else {
    tEl.innerHTML = '<div style="text-align:center;padding:18px 0;">暂无工单记录，有问题随时点击右上角提交</div>';
  }
}

// ================= 支付、早鸟价与优惠码 =================
function renderPaymentSummary() {
  if (!selectedPlan) return;
  const el = document.getElementById('paymentDetails');
  const fc = flipCardConfig;
  const eligibleFlip = Boolean(fc && fc.active && (fc.targetPlans.length === 0 || fc.targetPlans.includes(selectedPlan.code)));
  const flipPerkHtml = eligibleFlip
    ? `<div style="margin-top:4px;color:#fbbf24;font-weight:700;font-size:0.78rem;">🎁 开通送 1 次抽奖：100%中奖，最高买一送一！</div>`
    : '';
  if (appliedCoupon) {
    el.innerHTML =
      `购买套餐：<b>${escapeHtml(selectedPlan.name)}</b><br>` +
      `原价：<s>¥${appliedCoupon.originalAmount}</s> &nbsp; 优惠码立减：<b style="color:#f59e0b;">-¥${appliedCoupon.discountAmount}</b><br>` +
      `折后实付：<b style="color:#10b981;font-size:1.25rem;">¥${appliedCoupon.finalAmount}</b>${flipPerkHtml}`;
  } else {
    el.innerHTML =
      `购买套餐：<b>${escapeHtml(selectedPlan.name)}</b><br>` +
      `应付金额：<b style="color:#10b981;font-size:1.2rem;">¥${selectedPlan.originalPrice}</b>${flipPerkHtml}`;
  }
}

async function verifyCoupon() {
  const code = document.getElementById('couponInput').value.trim().toUpperCase();
  const msg = document.getElementById('couponMsg');
  if (!code) { appliedCoupon = null; msg.textContent = ''; renderPaymentSummary(); return; }
  msg.textContent = '核验中...';
  try {
    const res = await fetch(API_BASE + '/api/coupon/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, planCode: selectedPlan.code })
    });
    const data = await res.json();
    if (!res.ok) { appliedCoupon = null; msg.textContent = '❌ ' + (data.error || '无效优惠码'); msg.style.color = '#ef4444'; renderPaymentSummary(); return; }
    appliedCoupon = data;
    msg.textContent = `✅ 已应用优惠码 ${data.code}（${data.desc}，与早鸟不叠加，按原价计算），请按折后金额扫码！`;
    msg.style.color = '#10b981';
    renderPaymentSummary();
  } catch (e) { msg.textContent = '核验失败'; }
}

async function submitOrder() {
  const token = localStorage.getItem('tvbox_token');
  const payLast6 = document.getElementById('payLast6').value.trim();
  const msgEl = document.getElementById('payStatusMsg');
  if (!/^\d{6}$/.test(payLast6)) { showToast('请输入支付账单订单号的后 6 位数字'); return; }

  const btn = document.getElementById('submitOrderBtn');

  // ===== 分支 A：游客免注册手机号极速直购 =====
  if (!token) {
    const phone = (document.getElementById('guestPhone')?.value || '').trim();
    const password = document.getElementById('guestPassword')?.value || '';
    const inviteCode = (document.getElementById('guestInviteCode')?.value || localStorage.getItem('tvbox_ref') || '').trim();
    if (!/^1[3-9]\d{9}$/.test(phone)) {
      showToast('请输入正确的 11 位手机号');
      document.getElementById('guestPhone')?.focus();
      return;
    }
    if (!password || password.length < 8) {
      showToast('请设置至少 8 位登录密码');
      document.getElementById('guestPassword')?.focus();
      return;
    }

    btn.disabled = true;
    btn.textContent = '提交中...';
    try {
      const res = await fetch(API_BASE + '/api/orders/guest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone,
          password,
          planCode: selectedPlan.code,
          payMethod: selectedPayMethod,
          payLast6,
          couponCode: appliedCoupon ? appliedCoupon.code : '',
          inviteCode,
          groupbuyId: localStorage.getItem('tvbox_gb') || ''
        })
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || '提交失败', 3600);
        if (data.code === 'PHONE_EXISTS') {
          msgEl.innerHTML = `<b style="color:#f59e0b;">${escapeHtml(data.error)}</b>`;
        }
        btn.disabled = false;
        btn.textContent = '我已完成支付，提交并自动建号';
        return;
      }

      const pendingObj = { orderNo: data.orderNo, key: data.querySecret, phone, ts: Date.now() };
      setGuestOrderCache(pendingObj);

      msgEl.innerHTML = '<b style="color:#10b981;">✅ 已提交！等待管理员核账，通过后将自动建号并登录（请勿关闭页面，刷新也会自动恢复）...</b>';
      startGuestOrderPolling(pendingObj, msgEl, btn);
    } catch (err) {
      showToast('网络异常，请重试');
      btn.disabled = false;
      btn.textContent = '我已完成支付，提交并自动建号';
    }
    return;
  }

  // ===== 分支 B：已登录会员正常下单 =====
  btn.disabled = true;
  btn.textContent = '正在提交...';
  try {
    const res = await fetch(API_BASE + '/api/orders', {
      method: 'POST',
      headers: deviceHeaders({ 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token }),
      body: JSON.stringify({ planCode: selectedPlan.code, payMethod: selectedPayMethod, payLast6, couponCode: appliedCoupon ? appliedCoupon.code : '', groupbuyId: localStorage.getItem('tvbox_gb') || '' })
    });
    const data = await res.json();
    if (!res.ok) { showToast(data.error || '提交失败'); btn.disabled = false; btn.textContent = '我已完成支付，提交审核'; return; }

    msgEl.innerHTML = '<b style="color:#10b981;">✅ 已提交！等待管理员核账（页面自动刷新）...</b>';
    checkLoginState();
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(async () => {
      const meRes = await fetch(API_BASE + '/api/me', { headers: deviceHeaders({ 'Authorization': 'Bearer ' + token }) });
      const meData = await meRes.json();
      const target = (meData.orders || []).find(o => o.order_no === data.orderNo);
      if (target && target.status === 'approved') {
        clearInterval(pollTimer);
        document.getElementById('paymentModal').classList.add('hidden');
        showToast('🎉 审核通过！会员已到账，获赠 1 次抽奖机会！', 4500);
        currentMemberActivities = meData.activities || null;
        renderAccountDashboard(meData.user, meData.orders, meData.tickets);
        loadFlipCardStatus();
        switchView('mine');
      } else if (target && target.status === 'rejected') {
        clearInterval(pollTimer);
        msgEl.innerHTML = '<b style="color:#ef4444;">❌ 尾号核实未通过，请检查后重新提交。</b>';
        btn.disabled = false;
        btn.textContent = '重新提交审核';
      }
    }, 5000);
  } catch (err) {
    showToast('网络异常，请重试');
    btn.disabled = false;
    btn.textContent = '我已完成支付，提交审核';
  }
}

function startGuestOrderPolling(pendingObj, msgEl, btn) {
  if (pollTimer) clearInterval(pollTimer);
  const pollOnce = async () => {
    try {
      const r = await fetch(`${API_BASE}/api/orders/guest-status?orderNo=${encodeURIComponent(pendingObj.orderNo)}&key=${encodeURIComponent(pendingObj.key)}`);
      if (!r.ok) return;
      const st = await r.json();
      if (st.status === 'approved' && st.token) {
        clearInterval(pollTimer);
        clearGuestOrderCache();
        localStorage.setItem('tvbox_token', st.token);
        document.getElementById('paymentModal')?.classList.add('hidden');
        await checkLoginState();
        showGuestSuccessModal(st);
      } else if (st.status === 'rejected') {
        clearInterval(pollTimer);
        clearGuestOrderCache();
        if (msgEl) msgEl.innerHTML = '<b style="color:#ef4444;">❌ 尾号核实未通过，请核对账单后 6 位重新提交。</b>';
        if (btn) { btn.disabled = false; btn.textContent = '重新提交审核'; }
      }
    } catch (e) {}
  };
  pollTimer = setInterval(pollOnce, 5000);
}

async function checkPendingGuestOrderOnLoad() {
  try {
    const obj = getGuestOrderCache();
    if (!obj) return;
    if (!obj || !obj.orderNo || !obj.key || (Date.now() - Number(obj.ts || 0) > 7 * 24 * 3600 * 1000)) {
      clearGuestOrderCache();
      return;
    }
    const r = await fetch(`${API_BASE}/api/orders/guest-status?orderNo=${encodeURIComponent(obj.orderNo)}&key=${encodeURIComponent(obj.key)}`);
    if (!r.ok) return;
    const st = await r.json();
    if (st.status === 'approved' && st.token) {
      clearGuestOrderCache();
      localStorage.setItem('tvbox_token', st.token);
      await checkLoginState();
      showGuestSuccessModal(st);
    } else if (st.status === 'pending') {
      showToast('您有一笔直购订单正在审核中，通过后将自动为您登录…', 3500);
      startGuestOrderPolling(obj, null, null);
    } else if (st.status === 'rejected') {
      clearGuestOrderCache();
    }
  } catch (e) {}
}

function showGuestSuccessModal(st) {
  const box = document.getElementById('guestSuccessDetails');
  const modal = document.getElementById('guestSuccessModal');
  if (!box || !modal) return;
  const bonusLines = [];
  if (st.trialDaysAdded > 0) bonusLines.push(`🎁 新客赠礼自动叠加：<b>+${st.trialDaysAdded} 天</b>`);
  if (st.inviteRewardDaysAdded > 0) bonusLines.push(`🤝 好友邀请福利叠加：<b>+${st.inviteRewardDaysAdded} 天</b>`);
  const bonusHtml = bonusLines.length > 0 ? `<br>${bonusLines.join('<br>')}` : '';

  const pwdRow = st.initPassword
    ? `🔑 初始密码：<b style="color:var(--accent);font-size:1.1rem;">${escapeHtml(st.initPassword)}</b>`
    : `🔑 登录密码：<b style="color:var(--accent);">您刚刚设置的密码</b>`;
  box.innerHTML = `
    📱 登录账号：<b style="color:var(--primary);font-size:1.05rem;">${escapeHtml(st.account)}</b><br>
    ${pwdRow}<br>
    📺 当前权益：点播剩 <b>${st.vodDaysLeft} 天</b> · 直播剩 <b>${st.liveDaysLeft} 天</b>${bonusHtml}<br>
    🚀 专属订阅地址：<br><code class="sub-url-code" style="margin-top:4px;word-break:break-all;">${escapeHtml(st.allSubUrl)}</code>
  `;
  const credBtn = document.getElementById('copyGuestCredBtn');
  if (credBtn) {
    const pwdCopy = st.initPassword ? `初始密码：${st.initPassword}` : '密码：您下单时设置的密码';
    credBtn.onclick = () => copyText(`TVBox 账号(手机号)：${st.account}\n${pwdCopy}\n专属订阅地址：${st.allSubUrl}`, credBtn);
  }
  const subBtn = document.getElementById('copyGuestSubBtn');
  if (subBtn) {
    subBtn.onclick = () => copyText(st.allSubUrl, subBtn);
  }
  const gFlipBtn = document.getElementById('guestSuccessFlipBtn');
  if (gFlipBtn) gFlipBtn.classList.toggle('hidden', !(flipCardConfig && flipCardConfig.active));
  modal.classList.remove('hidden');
}

async function submitChangePassword() {
  const token = localStorage.getItem('tvbox_token');
  if (!token) { openAuthModal(false); return; }
  const oldPassword = document.getElementById('chgOldPwd').value;
  const newPassword = document.getElementById('chgNewPwd').value;
  const newPassword2 = document.getElementById('chgNewPwd2').value;
  const msg = document.getElementById('changePwdMsg');
  msg.style.color = '#ef4444';
  if (!oldPassword || !newPassword) { msg.textContent = '请填写当前密码和新密码'; return; }
  if (newPassword.length < 8) { msg.textContent = '新密码至少需要 8 位字符'; return; }
  if (newPassword !== newPassword2) { msg.textContent = '两次输入的新密码不一致'; return; }

  const btn = document.getElementById('confirmChangePwdBtn');
  btn.disabled = true;
  btn.textContent = '正在修改...';
  try {
    const res = await fetch(API_BASE + '/api/profile/change-password', {
      method: 'POST',
      headers: deviceHeaders({ 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token }),
      body: JSON.stringify({ oldPassword, newPassword })
    });
    const data = await res.json();
    if (!res.ok) {
      msg.textContent = data.error || '修改失败';
      return;
    }
    msg.style.color = '#10b981';
    msg.textContent = '✅ ' + (data.message || '密码修改成功！');
    showToast('✅ 登录密码已更新！', 3000);
    setTimeout(() => document.getElementById('changePwdModal').classList.add('hidden'), 900);
  } catch (e) {
    msg.textContent = '网络异常，请重试';
  } finally {
    btn.disabled = false;
    btn.textContent = '确认修改密码';
  }
}

// ================= 工单与密码重置 =================
async function submitTicket() {
  const token = localStorage.getItem('tvbox_token');
  const category = document.getElementById('ticketCategory').value;
  const subject = document.getElementById('ticketSubject').value.trim();
  const content = document.getElementById('ticketContent').value.trim();
  const msg = document.getElementById('ticketMsg');
  if (!subject || !content) { msg.textContent = '请填写标题与问题描述'; msg.style.color = '#ef4444'; return; }
  const res = await fetch(API_BASE + '/api/tickets', {
    method: 'POST',
    headers: deviceHeaders({ 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token }),
    body: JSON.stringify({ category, subject, content })
  });
  const data = await res.json();
  if (!res.ok) { msg.textContent = data.error || '提交失败'; msg.style.color = '#ef4444'; return; }
  document.getElementById('ticketModal').classList.add('hidden');
  showToast('工单已提交，客服将尽快回复！');
  checkLoginState();
}

async function sendResetCode() {
  const email = document.getElementById('resetEmail').value.trim();
  const msg = document.getElementById('resetMsg');
  const btn = document.getElementById('sendResetCodeBtn');
  if (!email) { msg.textContent = '请先输入注册邮箱'; msg.style.color = '#ef4444'; return; }
  if (resetCodeCooldown > 0) return;

  if (btn) { btn.disabled = true; btn.textContent = '发送中...'; }
  msg.textContent = '';
  try {
    const res = await fetch(API_BASE + '/api/send-reset-code', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email })
    });
    const data = await res.json();
    msg.textContent = data.message || data.error || '';
    msg.style.color = res.ok ? '#10b981' : '#ef4444';
    if (!res.ok) {
      if (btn) { btn.disabled = false; btn.textContent = '发送验证码'; }
      return;
    }
    if (resetCodeTimer) clearInterval(resetCodeTimer);
    resetCodeCooldown = 60;
    if (btn) { btn.disabled = true; btn.textContent = `${resetCodeCooldown}s 后重发`; }
    resetCodeTimer = setInterval(() => {
      resetCodeCooldown--;
      if (resetCodeCooldown <= 0) {
        clearInterval(resetCodeTimer);
        resetCodeTimer = null;
        resetCodeCooldown = 0;
        if (btn) { btn.disabled = false; btn.textContent = '发送验证码'; }
      } else if (btn) {
        btn.textContent = `${resetCodeCooldown}s 后重发`;
      }
    }, 1000);
    showToast('验证码已发送！若收件箱未看到邮件，请检查「垃圾邮件 / 广告箱」。', 4000);
  } catch (e) {
    msg.textContent = '网络请求失败，请稍后再试';
    msg.style.color = '#ef4444';
    if (btn) { btn.disabled = false; btn.textContent = '发送验证码'; }
  }
}

async function confirmResetPassword() {
  const email = document.getElementById('resetEmail').value.trim();
  const code = document.getElementById('resetCode').value.trim();
  const newPassword = document.getElementById('resetNewPwd').value;
  const msg = document.getElementById('resetMsg');
  const res = await fetch(API_BASE + '/api/reset-password', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, code, newPassword })
  });
  const data = await res.json();
  msg.textContent = data.message || data.error;
  msg.style.color = res.ok ? '#10b981' : '#ef4444';
  if (res.ok) {
    setTimeout(() => { document.getElementById('resetModal').classList.add('hidden'); openAuthModal(false); }, 900);
  }
}

// ================= 本地家庭宽带真实拉流测速 =================
function stripSiteKeyMaskClient(siteKey) {
  return String(siteKey || '').replace(/^(?:line_\d+_|route_)/, '').trim();
}

function cleanBaseSiteName(name) {
  const s = String(name || '')
    .replace(/^\d+[丨·.\-\s]+/, '')
    .replace(/\d{2}$/, '')
    .trim();
  const stripped = s.replace(/(?:资源网|资源站|资源)+$/, '').trim();
  return stripped || s;
}

function applySmartSiteGridLayout(gridEl, count) {
  if (!gridEl || !count) return;
  const n = Number(count);
  // 电脑端在 3~4 列之间智能选出最饱满、卡片宽敞不挤压的列数（绝不出现 6 列竖排挤压）
  let desktopCols = 4;
  if (n <= 3) {
    desktopCols = Math.max(1, n);
  } else if (n % 4 === 0) {
    desktopCols = 4;
  } else if (n % 3 === 0) {
    desktopCols = 3;
  } else {
    const empty4 = 4 - (n % 4);
    const empty3 = 3 - (n % 3);
    desktopCols = empty3 < empty4 ? 3 : 4;
  }
  const tabletCols = n === 1 ? 1 : 2;
  const mobileCols = n === 1 ? 1 : 2;
  gridEl.style.setProperty('--site-cols-desktop', String(desktopCols));
  gridEl.style.setProperty('--site-cols-tablet', String(tabletCols));
  gridEl.style.setProperty('--site-cols-mobile', String(mobileCols));
}

// ================= V19 千人千面双维度测速与排序引擎（网页端 vs TVBox 端各自最优） =================
const PERSONAL_VOD_STORAGE_KEY = 'tvbox_personal_vod_v2';
let activeSiteRankView = 'web'; // 'web' | 'tvbox'
let personalVodMetrics = {};    // { [rawKey]: { webState, speedMBs, latencyMs, probeMs, updatedAt } }
let personalSavedTvOrder = [];  // 历史云端保存的 TVBox 顺序（冷启动兜底）
let personalSavedWebOrder = []; // 历史云端保存的 Web 顺序
let silentCalibrationRunning = false;
let silentCalibrationDoneTs = 0;

function getSiteMetric(rawKey) {
  const rk = stripSiteKeyMaskClient(rawKey);
  return personalVodMetrics[rk] || { webState: 'idle', speedMBs: 0, latencyMs: 9999, probeMs: 9999, updatedAt: 0 };
}

function setSiteMetric(rawKey, patch) {
  const rk = stripSiteKeyMaskClient(rawKey);
  if (!rk) return;
  const prev = getSiteMetric(rk);
  personalVodMetrics[rk] = {
    ...prev,
    ...patch,
    updatedAt: Date.now()
  };
}

function hydratePersonalVodState() {
  try {
    const raw = localStorage.getItem(PERSONAL_VOD_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        if (parsed.metrics && typeof parsed.metrics === 'object') {
          personalVodMetrics = { ...parsed.metrics, ...personalVodMetrics };
        }
        if (Array.isArray(parsed.order) && personalSavedTvOrder.length === 0) {
          personalSavedTvOrder = parsed.order;
        }
        if (Array.isArray(parsed.webOrder) && personalSavedWebOrder.length === 0) {
          personalSavedWebOrder = parsed.webOrder;
        }
        if (parsed.tagRank !== undefined) {
          const el = document.getElementById('optTagRank');
          if (el) el.checked = Boolean(parsed.tagRank);
        }
        if (parsed.showSpeed !== undefined) {
          const el = document.getElementById('optShowSpeed');
          if (el) el.checked = Boolean(parsed.showSpeed);
        }
      }
    }
  } catch (e) {}
}

function mergeCloudPersonalVodConfig(cfg) {
  if (!cfg || typeof cfg !== 'object') return;
  if (cfg.metrics && typeof cfg.metrics === 'object') {
    for (const [k, v] of Object.entries(cfg.metrics)) {
      const rk = stripSiteKeyMaskClient(k);
      if (!rk || !v) continue;
      const local = personalVodMetrics[rk];
      if (!local || Number(v.updatedAt || 0) > Number(local.updatedAt || 0)) {
        personalVodMetrics[rk] = {
          webState: v.webState || 'idle',
          speedMBs: Number(v.speedMBs || 0),
          latencyMs: Number(v.latencyMs || 9999),
          probeMs: Number(v.probeMs || 9999),
          sampleCount: Number(v.sampleCount || 0),
          updatedAt: Number(v.updatedAt || 0)
        };
      }
    }
  }
  if (Array.isArray(cfg.order) && cfg.order.length > 0) {
    personalSavedTvOrder = cfg.order.map(stripSiteKeyMaskClient);
  }
  if (Array.isArray(cfg.webOrder) && cfg.webOrder.length > 0) {
    personalSavedWebOrder = cfg.webOrder.map(stripSiteKeyMaskClient);
  }
  if (cfg.tagRank !== undefined) {
    const el = document.getElementById('optTagRank');
    if (el) el.checked = Boolean(cfg.tagRank);
  }
  if (cfg.showSpeed !== undefined) {
    const el = document.getElementById('optShowSpeed');
    if (el) el.checked = Boolean(cfg.showSpeed);
  }
  persistPersonalVodState();
  renderSiteList();
  if (activeVodMovie) {
    resortActiveMovieSourcesForWeb();
    renderVodLinePillsOnly();
  }
}

// 网页端个人排序：实测流畅均速(降序) > 静默探测支持网页跨域(延迟升序) > 未测 > 网页跨域受限(沉底不删) > 超时(沉底不删)
function compareForWeb(rawA, rawB, defRankA = 9999, defRankB = 9999) {
  const mA = getSiteMetric(rawA);
  const mB = getSiteMetric(rawB);
  const tierOf = (m) => {
    if (m.webState === 'ok') return 1;
    if (m.webState === 'web_ready') return 2;
    if (m.webState === 'idle') return 3;
    if (m.webState === 'cors') return 4;
    return 5;
  };
  const tA = tierOf(mA);
  const tB = tierOf(mB);
  if (tA !== tB) return tA - tB;

  if (tA === 1) {
    if ((mB.speedMBs || 0) !== (mA.speedMBs || 0)) return (mB.speedMBs || 0) - (mA.speedMBs || 0);
    if ((mA.latencyMs || 9999) !== (mB.latencyMs || 9999)) return (mA.latencyMs || 9999) - (mB.latencyMs || 9999);
  }
  if (tA === 2 || tA === 4) {
    if ((mA.probeMs || 9999) !== (mB.probeMs || 9999)) return (mA.probeMs || 9999) - (mB.probeMs || 9999);
  }
  const savedIdxA = personalSavedWebOrder.indexOf(rawA);
  const savedIdxB = personalSavedWebOrder.indexOf(rawB);
  if (savedIdxA >= 0 && savedIdxB >= 0 && savedIdxA !== savedIdxB) return savedIdxA - savedIdxB;
  return defRankA - defRankB;
}

// TVBox 端个人排序：实测均速(降序) > 网络连通站[含网页CORS受限的国内大站!](延迟升序) > 未测 > 真超时站(沉底不删)
function compareForTvBox(rawA, rawB, defRankA = 9999, defRankB = 9999) {
  const mA = getSiteMetric(rawA);
  const mB = getSiteMetric(rawB);
  const tierOf = (m) => {
    if (m.speedMBs > 0) return 1;
    if (m.webState === 'ok' || m.webState === 'web_ready' || m.webState === 'cors') return 2;
    if (m.webState === 'idle') return 3;
    return 4;
  };
  const tA = tierOf(mA);
  const tB = tierOf(mB);
  if (tA !== tB) return tA - tB;

  if (tA === 1) {
    if ((mB.speedMBs || 0) !== (mA.speedMBs || 0)) return (mB.speedMBs || 0) - (mA.speedMBs || 0);
    return (mA.latencyMs || 9999) - (mB.latencyMs || 9999);
  }
  if (tA === 2) {
    const latA = (mA.probeMs < 9000 ? mA.probeMs : mA.latencyMs) || 9999;
    const latB = (mB.probeMs < 9000 ? mB.probeMs : mB.latencyMs) || 9999;
    if (latA !== latB) return latA - latB;
  }
  const savedIdxA = personalSavedTvOrder.indexOf(rawA);
  const savedIdxB = personalSavedTvOrder.indexOf(rawB);
  if (savedIdxA >= 0 && savedIdxB >= 0 && savedIdxA !== savedIdxB) return savedIdxA - savedIdxB;
  return defRankA - defRankB;
}

function getSortedSitesForView(viewMode = 'web') {
  const cmp = viewMode === 'tvbox' ? compareForTvBox : compareForWeb;
  return [...currentSites].sort((a, b) => cmp(a.rawKey, b.rawKey, a.defaultRank || 9999, b.defaultRank || 9999));
}

function persistPersonalVodState() {
  try {
    const tvList = getSortedSitesForView('tvbox').map(s => s.rawKey);
    const webList = getSortedSitesForView('web').map(s => s.rawKey);
    const payload = {
      v: 2,
      order: tvList,
      webOrder: webList,
      metrics: personalVodMetrics,
      tagRank: document.getElementById('optTagRank')?.checked ?? true,
      showSpeed: document.getElementById('optShowSpeed')?.checked ?? false
    };
    localStorage.setItem(PERSONAL_VOD_STORAGE_KEY, JSON.stringify(payload));
  } catch (e) {}
}

function renderSiteList() {
  const box = document.getElementById('siteList');
  if (!box) return;
  const list = getSortedSitesForView(activeSiteRankView);
  const tagRank = document.getElementById('optTagRank')?.checked ?? true;
  const showSpeed = document.getElementById('optShowSpeed')?.checked ?? false;

  let webOkCnt = 0, corsCnt = 0, timeoutCnt = 0;
  list.forEach(s => {
    const m = getSiteMetric(s.rawKey);
    if (m.webState === 'ok' || m.webState === 'web_ready') webOkCnt++;
    else if (m.webState === 'cors') corsCnt++;
    else if (m.webState === 'timeout') timeoutCnt++;
  });

  const badge = document.getElementById('speedModeBadge');
  if (badge && !silentCalibrationRunning) {
    badge.textContent = `全部 ${list.length} 条路线 · 网页可播 ${webOkCnt} · 仅电视 ${corsCnt}${timeoutCnt > 0 ? ' · 超时 ' + timeoutCnt : ''}`;
  }

  applySmartSiteGridLayout(box, list.length);

  let rankSeq = 0;
  box.innerHTML = list.map((site, idx) => {
    const m = getSiteMetric(site.rawKey);
    const base = cleanBaseSiteName(site.name);
    const isMeasured = m.webState !== 'idle';
    const isTopGood = activeSiteRankView === 'tvbox'
      ? (m.webState !== 'timeout')
      : (m.webState === 'ok' || m.webState === 'web_ready');

    if (isTopGood) rankSeq++;
    const rankNum = isTopGood ? rankSeq : (idx + 1);
    let title = (tagRank && isTopGood && isMeasured) ? `${base}${String(rankNum).padStart(2, '0')}` : base;
    if (showSpeed && m.speedMBs > 0) title += ` [${m.speedMBs.toFixed(1)}M]`;

    let tagHtml = '<span class="site-mode-tag unknown">待测</span>';
    let cardCls = '';
    let speedHtml = '<span class="muted-sm">待校准</span>';
    let subNote = '点击看片测速';

    if (m.webState === 'ok') {
      tagHtml = '<span class="site-mode-tag web">🌐 网页+电视</span>';
      cardCls = 'ok';
      const spdCls = m.speedMBs >= 3 ? 'speed-fast' : (m.speedMBs >= 1 ? 'speed-mid' : 'speed-slow');
      speedHtml = `<span class="speed-val ${spdCls}">${m.speedMBs > 0 ? m.speedMBs.toFixed(1) + 'M/s' : '流畅'}</span>`;
      subNote = m.latencyMs < 9000 ? `延迟 ${m.latencyMs}ms` : '实测流畅';
    } else if (m.webState === 'web_ready') {
      tagHtml = '<span class="site-mode-tag ready">🌐 网页+电视</span>';
      cardCls = 'ok';
      speedHtml = `<span class="speed-val speed-mid">${m.probeMs < 9000 ? m.probeMs + 'ms' : '连通'}</span>`;
      subNote = '看片测均速';
    } else if (m.webState === 'cors') {
      tagHtml = '<span class="site-mode-tag cors">📺 仅电视</span>';
      cardCls = activeSiteRankView === 'tvbox' ? 'ok' : '';
      const clrStyle = activeSiteRankView === 'tvbox' ? '' : 'color:#94a3b8;';
      const clsStr = activeSiteRankView === 'tvbox' ? 'speed-mid' : '';
      speedHtml = `<span class="speed-val ${clsStr}" style="${clrStyle}">${m.probeMs < 9000 ? m.probeMs + 'ms' : '可用'}</span>`;
      subNote = '网页跨域受限';
    } else if (m.webState === 'timeout') {
      tagHtml = '<span class="site-mode-tag timeout">连接超时</span>';
      cardCls = 'failed';
      speedHtml = '<span class="speed-val speed-slow">超时</span>';
      subNote = '暂不可达';
    }

    const badgeClass = (isTopGood && rankNum <= 3 && isMeasured) ? 'rank-badge top3' : 'rank-badge';
    const badgeText = String(idx + 1).padStart(2, '0');
    return `
      <div class="site-card ${cardCls}">
        <div class="site-card-top">
          <div class="site-title">
            <span class="${badgeClass}">${badgeText}</span>
            <span class="site-name-txt" title="${escapeHtml(title)}">${escapeHtml(title)}</span>
          </div>
          <div class="site-metrics">${speedHtml}</div>
        </div>
        <div class="site-card-bot">
          ${tagHtml}
          <span class="site-sub-note">${subNote}</span>
        </div>
      </div>`;
  }).join('');
}

// 后台静默轻量校准：只用热播片单里的 CDN .m3u8 地址，绝不泄露采集站域名，不伪造 MB/s，精准区分「网页可播 / 电视可用(CORS) / 真超时」
async function probeSingleStreamConnectivity(streamUrl) {
  const sep = streamUrl.includes('?') ? '&' : '?';
  const testUrl = `${streamUrl}${sep}_p=${Date.now()}`;
  const t0 = performance.now();
  try {
    const resp = await fetch(testUrl, { mode: 'cors', cache: 'no-store', signal: AbortSignal.timeout(2800) });
    const ms = Math.max(15, Math.round(performance.now() - t0));
    if (resp.ok) {
      return { state: 'web_ready', probeMs: ms };
    }
    return { state: 'cors', probeMs: ms };
  } catch (err) {
    if (err && err.name === 'TimeoutError') {
      return { state: 'timeout', probeMs: 9999 };
    }
    const t1 = performance.now();
    try {
      await fetch(testUrl, { mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(3000) });
      const ms2 = Math.max(15, Math.round(performance.now() - t1));
      return { state: 'cors', probeMs: ms2 };
    } catch (err2) {
      return { state: 'timeout', probeMs: 9999 };
    }
  }
}

async function scheduleSilentSiteCalibration(force = false) {
  if (silentCalibrationRunning) return;
  if (!force && Date.now() - silentCalibrationDoneTs < 6 * 3600 * 1000 && Object.keys(personalVodMetrics).length > 0) {
    return;
  }
  if (!Array.isArray(vodHotMovies) || vodHotMovies.length === 0 || currentSites.length === 0) return;

  const sampleUrlMap = new Map();
  for (const m of vodHotMovies) {
    for (const src of (m.sources || [])) {
      const rk = src.rawKey || stripSiteKeyMaskClient(src.siteKey);
      const firstEp = src.episodes?.[0]?.url;
      if (rk && firstEp && !sampleUrlMap.has(rk)) {
        sampleUrlMap.set(rk, firstEp);
      }
    }
  }

  const now = Date.now();
  const targets = currentSites.filter(s => {
    if (!sampleUrlMap.has(s.rawKey)) return false;
    if (force) return true;
    const m = getSiteMetric(s.rawKey);
    if (m.webState === 'ok' && m.speedMBs > 0 && (now - m.updatedAt < 6 * 3600 * 1000)) return false;
    return m.webState === 'idle' || (now - m.updatedAt > 6 * 3600 * 1000);
  });

  if (targets.length === 0) return;

  silentCalibrationRunning = true;
  const badge = document.getElementById('speedModeBadge');
  const reprobeBtn = document.getElementById('reprobeLatencyBtn');
  if (reprobeBtn) { reprobeBtn.disabled = true; reprobeBtn.textContent = '⏳ 校准中...'; }

  let done = 0;
  const queue = [...targets];
  const worker = async () => {
    while (queue.length > 0) {
      const site = queue.shift();
      const url = sampleUrlMap.get(site.rawKey);
      if (!url) continue;
      const res = await probeSingleStreamConnectivity(url);
      const prev = getSiteMetric(site.rawKey);
      if (res.state === 'web_ready') {
        setSiteMetric(site.rawKey, {
          webState: prev.webState === 'ok' ? 'ok' : 'web_ready',
          probeMs: res.probeMs
        });
      } else if (res.state === 'cors') {
        setSiteMetric(site.rawKey, {
          webState: 'cors',
          speedMBs: 0,
          probeMs: res.probeMs
        });
      } else {
        setSiteMetric(site.rawKey, {
          webState: 'timeout',
          speedMBs: 0,
          probeMs: 9999
        });
      }
      done++;
      if (badge) badge.textContent = `⚡ 静默校准您家宽带延迟 (${done}/${targets.length})...`;
      renderSiteList();
    }
  };

  try {
    await Promise.all([worker(), worker(), worker()]);
    silentCalibrationDoneTs = Date.now();
    persistPersonalVodState();
    autoSyncUserOrderQuietly();
    if (activeVodMovie) {
      resortActiveMovieSourcesForWeb();
      renderVodLinePillsOnly();
    }
    if (force) showToast('✅ 已按您当前宽带完成全平台延迟校准并排序！', 2800);
  } finally {
    silentCalibrationRunning = false;
    if (reprobeBtn) { reprobeBtn.disabled = false; reprobeBtn.textContent = '🔄 校准延迟'; }
    renderSiteList();
  }
}

async function saveCustomOrder() {
  const token = localStorage.getItem('tvbox_token');
  if (!token) { showToast('请先登录后再同步个人排序到云端'); openAuthModal(false); return; }
  const tagRank = document.getElementById('optTagRank')?.checked ?? true;
  const showSpeed = document.getElementById('optShowSpeed')?.checked ?? false;
  const siteOrder = getSortedSitesForView('tvbox').map(s => s.rawKey);
  const webOrder = getSortedSitesForView('web').map(s => s.rawKey);
  persistPersonalVodState();

  const res = await fetch(API_BASE + '/api/save-order', {
    method: 'POST',
    headers: deviceHeaders({ 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token }),
    body: JSON.stringify({ siteOrder, webOrder, metrics: personalVodMetrics, tagRank, showSpeed })
  });
  const data = await res.json();
  showToast(data.message || data.error, 3200);
}

// ================= 工具函数 =================
function copyText(text, btn) {
  const done = () => {
    showToast('✅ 已复制到剪贴板');
    if (btn) { const old = btn.textContent; btn.textContent = '✅ 已复制'; setTimeout(() => btn.textContent = old, 1800); }
  };
  navigator.clipboard.writeText(text).then(done).catch(() => {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta);
    done();
  });
}
function daysLeft(ts) { return Math.max(1, Math.ceil((ts - Date.now()) / (24 * 3600 * 1000))); }
function formatDate(ts) {
  if (!ts || ts <= 0) return '未开通';
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, s => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[s]));
}

function formatDateTime(ts) {
  if (!ts) return '-';
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

async function deleteUserTicket(ticketNo) {
  if (!confirm('确认删除这条工单记录？')) return;
  const token = localStorage.getItem('tvbox_token');
  const res = await fetch(API_BASE + '/api/tickets/delete', {
    method: 'POST',
    headers: deviceHeaders({ 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token }),
    body: JSON.stringify({ ticketNo })
  });
  const data = await res.json();
  showToast(data.message || data.error);
  checkLoginState();
}

async function batchDeleteUserTickets() {
  const checked = Array.from(document.querySelectorAll('.user-tk-cb:checked')).map(cb => cb.value);
  if (checked.length === 0) { showToast('请先勾选要删除的工单'); return; }
  if (!confirm(`确认批量删除选中的 ${checked.length} 条工单？`)) return;
  const token = localStorage.getItem('tvbox_token');
  const res = await fetch(API_BASE + '/api/tickets/batch-delete', {
    method: 'POST',
    headers: deviceHeaders({ 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token }),
    body: JSON.stringify({ ticketNos: checked })
  });
  const data = await res.json();
  const selAll = document.getElementById('userTicketSelectAll');
  if (selAll) selAll.checked = false;
  showToast(data.message || data.error);
  checkLoginState();
}

function renderApkDownloads(list) {
  const box = document.getElementById('apkDownloadsGrid');
  if (!box) return;
  const items = (Array.isArray(list) && list.length > 0) ? list : [
    { name: 'TVBox 通用最新版 (Android 5.0+)', desc: '推荐首选！智能电视、机顶盒、投影仪、安卓手机/平板全通用', tag: '🔥 推荐', url: '' },
    { name: 'TVBox 老旧设备兼容版 (Android 4.x)', desc: '专为安卓 4.1~4.4 老款电视与机顶盒优化，解决解析错误或闪退', tag: '老设备专用', url: '' }
  ];
  box.innerHTML = items.map(a => {
    const hasUrl = a.url && /^https?:\/\//i.test(a.url);
    const btnHtml = hasUrl
      ? `<a class="btn-primary btn-sm-pad" href="${escapeHtml(a.url)}" target="_blank" rel="noopener">⬇️ 下载此版本</a>`
      : `<button type="button" class="btn-secondary btn-sm-pad" onclick="switchView('mine');showToast('请登录后提交工单获取此版本安装包');">联系客服获取</button>`;
    return `
      <div class="dl-card">
        <div class="dl-icon">📦</div>
        <div class="dl-body">
          ${a.tag ? `<span class="apk-tag-pill">${escapeHtml(a.tag)}</span>` : ''}
          <h3>${escapeHtml(a.name)}</h3>
          <p class="muted-sm">${escapeHtml(a.desc || '')}</p>
        </div>
        ${btnHtml}
      </div>
    `;
  }).join('');
}

function openOnsiteBooking() {
  document.getElementById('onsiteMsg').textContent = '';
  document.getElementById('onsiteModal').classList.remove('hidden');
}

function openBarterModal() {
  const msg = document.getElementById('barterMsg');
  if (msg) msg.textContent = '';
  document.getElementById('barterModal')?.classList.remove('hidden');
}

async function submitBarterRequest() {
  const plan = document.getElementById('btPlan')?.value || 'TVBox 点播直播年卡';
  const mode = document.getElementById('btMode')?.value || '线上技能/虚拟卡券（免运费）';
  const city = (document.getElementById('btCity')?.value || '').trim();
  const contact = (document.getElementById('btContact')?.value || '').trim();
  const item = (document.getElementById('btItem')?.value || '').trim();
  const msg = document.getElementById('barterMsg');

  if (!contact || !item) {
    if (msg) {
      msg.textContent = '请填写联系微信/手机号以及准备交换的物品或技能说明';
      msg.style.color = '#ef4444';
    }
    return;
  }

  const btn = document.getElementById('submitBarterBtn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = '正在提交申请...';
  }
  try {
    const token = localStorage.getItem('tvbox_token');
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = 'Bearer ' + token;
    const r = await fetch(API_BASE + '/api/barter/submit', {
      method: 'POST',
      headers,
      body: JSON.stringify({ plan, mode, city, contact, item })
    });
    const d = await r.json();
    if (!r.ok) {
      if (msg) { msg.textContent = d.error || '提交失败，请稍后重试'; msg.style.color = '#ef4444'; }
    } else {
      if (msg) { msg.textContent = '✅ ' + (d.message || '提交成功！'); msg.style.color = '#10b981'; }
      showToast('已收到您的以物换会员申请，站长会尽快联系您！', 3800);
      if (document.getElementById('btItem')) document.getElementById('btItem').value = '';
      setTimeout(() => document.getElementById('barterModal')?.classList.add('hidden'), 1800);
    }
  } catch (e) {
    if (msg) { msg.textContent = '网络异常，请稍后再试'; msg.style.color = '#ef4444'; }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '提交置换申请（同步推送站长）';
    }
  }
}

async function submitOnsiteBooking() {
  const name = document.getElementById('osName').value.trim();
  const phone = document.getElementById('osPhone').value.trim();
  const address = document.getElementById('osAddress').value.trim();
  const timeSlot = document.getElementById('osTimeSlot').value;
  const device = document.getElementById('osDevice').value.trim();
  const msg = document.getElementById('onsiteMsg');

  if (!phone || !address) {
    msg.textContent = '请填写联系电话/微信与赣州城区小区地址';
    msg.style.color = '#ef4444';
    return;
  }

  const btn = document.getElementById('submitOnsiteBtn');
  btn.disabled = true;
  btn.textContent = '正在提交预约...';
  try {
    const headers = { 'Content-Type': 'application/json' };
    const token = localStorage.getItem('tvbox_token');
    if (token) headers['Authorization'] = 'Bearer ' + token;
    const res = await fetch(API_BASE + '/api/onsite-booking', {
      method: 'POST',
      headers,
      body: JSON.stringify({ name, phone, address, timeSlot, device })
    });
    const data = await res.json();
    if (!res.ok) {
      msg.textContent = data.error || '提交失败';
      msg.style.color = '#ef4444';
    } else {
      msg.textContent = '✅ ' + (data.message || '预约成功！');
      msg.style.color = '#10b981';
      showToast('🎉 上门安装预约已提交！', 3500);
      if (token) checkLoginState();
      setTimeout(() => document.getElementById('onsiteModal').classList.add('hidden'), 1200);
    }
  } catch (e) {
    msg.textContent = '网络异常，请重试';
    msg.style.color = '#ef4444';
  } finally {
    btn.disabled = false;
    btn.textContent = '提交上门安装预约（免登录）';
  }
}

function openImgLightbox(src) {
  const lb = document.getElementById('imgLightbox');
  const im = document.getElementById('lightboxImg');
  if (lb && im && src) { im.src = src; lb.classList.remove('hidden'); }
}

function switchInstallSubTab(subId) {
  if (subId !== 'sub-guide-dl' && typeof stopTutorialVideo === 'function') stopTutorialVideo();
  document.querySelectorAll('#installSubTabs .seg-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.subtab === subId);
  });
  document.querySelectorAll('.install-subpanel').forEach(p => {
    p.classList.toggle('active', p.id === subId);
  });
}

function stopTutorialVideo() {
  const wrap = document.getElementById('tutorialVideoWrap');
  if (!wrap) return;
  const v = wrap.querySelector('video');
  if (v && !v.paused) v.pause();
  const ifr = wrap.querySelector('iframe');
  if (ifr && ifr.src) {
    const src = ifr.src;
    ifr.src = src;
  }
}

function renderTutorialGuide(steps, desc) {
  const descEl = document.getElementById('tutorialVideoDesc');
  if (descEl && desc) descEl.textContent = desc;
  const wrap = document.getElementById('tutorialVideoWrap');
  if (!wrap) return;
  const list = Array.isArray(steps) ? steps.filter(s => s && (s.title || s.image || s.desc)) : [];
  if (list.length === 0) {
    wrap.innerHTML = `<div class="video-empty-slot">
      <div style="font-size:2.2rem;margin-bottom:8px;">🖼️</div>
      <div style="font-weight:700;margin-bottom:4px;">图文教程即将上线</div>
      <p class="muted-sm">管理员可在后台「站点设置 → 教程与上门」添加图片地址与文字说明，保存后立即在此展示。</p>
    </div>`;
    return;
  }
  wrap.innerHTML = `<div class="tutorial-steps-grid">${list.map((st, idx) => {
    const imgUrl = String(st.image || '').trim();
    const imgHtml = imgUrl
      ? `<div class="tutorial-step-img-box" onclick="openImgLightbox('${escapeHtml(imgUrl)}')">
           <img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(st.title || ('步骤 ' + (idx + 1)))}" loading="lazy">
           <span class="tutorial-step-zoom-tip">🔍 点击放大</span>
         </div>`
      : '';
    return `<div class="tutorial-step-card">
      <div class="tutorial-step-head">
        <span class="tutorial-step-num">${idx + 1}</span>
        <div class="tutorial-step-title">${escapeHtml(st.title || ('步骤 ' + (idx + 1)))}</div>
      </div>
      ${imgHtml}
      ${st.desc ? `<p class="tutorial-step-desc">${escapeHtml(st.desc)}</p>` : ''}
    </div>`;
  }).join('')}</div>`;
}
function renderTutorialVideo(videoUrl, videoDesc) {
  renderTutorialGuide([], videoDesc);
}

// ================= 老带新邀请码自动捕获 =================
function captureInviteRef() {
  try {
    const sp = new URLSearchParams(location.search);
    const ref = sp.get('ref');
    if (ref && /^[a-zA-Z0-9_-]{4,24}$/.test(ref)) {
      localStorage.setItem('tvbox_ref', ref);
    }
    const gb = sp.get('gb');
    if (gb && /^GB[A-Za-z0-9]{4,16}$/i.test(gb)) {
      localStorage.setItem('tvbox_gb', gb.toUpperCase());
    }
    const saved = localStorage.getItem('tvbox_ref') || '';
    const input = document.getElementById('registerInviteCode');
    if (input && saved) input.value = saved;
  } catch (e) {}
}

// ================= 订阅地址一键二维码弹窗 =================
function openSubQrModal(url, title) {
  const modal = document.getElementById('qrSubModal');
  const box = document.getElementById('qrSubBox');
  const urlEl = document.getElementById('qrSubUrlText');
  const titleEl = document.getElementById('qrSubTitle');
  const copyBtn = document.getElementById('qrSubCopyBtn');
  if (!modal || !box) return;

  if (titleEl) titleEl.textContent = '📱 ' + (title || '扫码获取订阅地址');
  if (urlEl) urlEl.textContent = url;
  if (copyBtn) copyBtn.onclick = () => copyText(url, copyBtn);
  box.innerHTML = '';

  if (typeof QRCode !== 'undefined') {
    try {
      new QRCode(box, { text: url, width: 190, height: 190, colorDark: '#0f172a', colorLight: '#ffffff', correctLevel: QRCode.CorrectLevel.M });
    } catch (e) {
      box.innerHTML = `<img src="https://api.qrserver.com/v1/create-qr-code/?size=190x190&data=${encodeURIComponent(url)}" alt="二维码">`;
    }
  } else {
    box.innerHTML = `<img src="https://api.qrserver.com/v1/create-qr-code/?size=190x190&data=${encodeURIComponent(url)}" alt="二维码">`;
  }
  modal.classList.remove('hidden');
}

// ================= 直播页：游客在线试看（仅保留网页可播 HTTPS 源 + 多源直切） =================
let freeLiveGroups = [];
let activeLiveChannel = null;
let activeLiveUrlIdx = 0;
let failedLiveSrcMap = {};
let activeHls = null;

// ================= 网页直播：真实加载速度统计 + 最快源自动置顶 + 会员自定义直播分类 =================
const LIVE_SPEED_STORAGE_KEY = 'tvbox_live_speed_v1';
let liveSourceSpeedMap = {}; // { [urlOrHost]: { speedMBs, latencyMs, samples, failCount, updatedAt } }

function loadLiveSpeedMap() {
  try {
    const raw = localStorage.getItem(LIVE_SPEED_STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p && typeof p === 'object') liveSourceSpeedMap = p;
    }
  } catch (e) {}
}
loadLiveSpeedMap();

function saveLiveSpeedMap() {
  try {
    // 最多保留最近 160 条节点/地址测速记录
    const entries = Object.entries(liveSourceSpeedMap)
      .sort((a, b) => (b[1]?.updatedAt || 0) - (a[1]?.updatedAt || 0))
      .slice(0, 160);
    liveSourceSpeedMap = Object.fromEntries(entries);
    localStorage.setItem(LIVE_SPEED_STORAGE_KEY, JSON.stringify(liveSourceSpeedMap));
  } catch (e) {}
}

function getLiveUrlHostKey(u) {
  try { return 'host:' + new URL(u).host; } catch (e) { return ''; }
}

function getLiveUrlSpeedStat(u) {
  const direct = liveSourceSpeedMap[u];
  if (direct && direct.speedMBs > 0) return direct;
  const hk = getLiveUrlHostKey(u);
  if (hk && liveSourceSpeedMap[hk] && liveSourceSpeedMap[hk].speedMBs > 0) return liveSourceSpeedMap[hk];
  return direct || (hk ? liveSourceSpeedMap[hk] : null) || { speedMBs: 0, latencyMs: 9999, samples: 0, failCount: 0 };
}

function recordLiveSpeedSample(streamUrl, speedMBs, latencyMs) {
  if (!streamUrl) return;
  const now = Date.now();
  const updateKey = (k) => {
    if (!k) return;
    const prev = liveSourceSpeedMap[k] || { speedMBs: 0, latencyMs: 9999, samples: 0, failCount: 0 };
    const newSpd = prev.speedMBs > 0 && speedMBs > 0
      ? Number((prev.speedMBs * 0.65 + speedMBs * 0.35).toFixed(2))
      : Number((speedMBs || prev.speedMBs || 0).toFixed(2));
    const newLat = prev.latencyMs < 9000 && latencyMs > 0
      ? Math.round(prev.latencyMs * 0.65 + latencyMs * 0.35)
      : Math.round(latencyMs || prev.latencyMs || 9999);
    liveSourceSpeedMap[k] = {
      speedMBs: newSpd,
      latencyMs: newLat,
      samples: (prev.samples || 0) + 1,
      failCount: 0,
      updatedAt: now
    };
  };
  updateKey(streamUrl);
  updateKey(getLiveUrlHostKey(streamUrl));
  saveLiveSpeedMap();
}

function markLiveUrlFailedStat(streamUrl) {
  if (!streamUrl) return;
  const prev = liveSourceSpeedMap[streamUrl] || { speedMBs: 0, latencyMs: 9999, samples: 0, failCount: 0 };
  liveSourceSpeedMap[streamUrl] = {
    ...prev,
    speedMBs: 0,
    failCount: (prev.failCount || 0) + 1,
    updatedAt: Date.now()
  };
  saveLiveSpeedMap();
}

function sortChannelUrlsByRealSpeed(urls) {
  if (!Array.isArray(urls) || urls.length <= 1) return urls || [];
  return [...urls].sort((a, b) => {
    const sA = getLiveUrlSpeedStat(a);
    const sB = getLiveUrlSpeedStat(b);
    const failA = (sA.failCount || 0) > 0 ? 1 : 0;
    const failB = (sB.failCount || 0) > 0 ? 1 : 0;
    if (failA !== failB) return failA - failB;
    if ((sB.speedMBs || 0) !== (sA.speedMBs || 0)) return (sB.speedMBs || 0) - (sA.speedMBs || 0);
    return (sA.latencyMs || 9999) - (sB.latencyMs || 9999);
  });
}

async function loadFreeLivePlayer() {
  const box = document.getElementById('livePlayerGroups');
  if (!box) return;
  try {
    const res = await fetch(API_BASE + '/api/free-live-list');
    const data = await res.json();
    if (!res.ok || !Array.isArray(data.groups) || data.groups.length === 0) {
      box.innerHTML = '<span class="muted-sm">当前暂无支持网页直连播放的 HTTPS 体验源，请复制首页免费地址到 TVBox 观看</span>';
      return;
    }
    if (data.maxChannels !== undefined) webLiveMaxChannels = Number(data.maxChannels);
    if (data.maxCctv !== undefined) webLiveMaxCctv = Number(data.maxCctv);
    if (data.maxSat !== undefined) webLiveMaxSatellite = Number(data.maxSat);
    updateWebLiveSubtitle();
    freeLiveGroups = data.groups.map(g => ({
      ...g,
      channels: (g.channels || []).map(ch => ({
        ...ch,
        urls: sortChannelUrlsByRealSpeed(ch.urls || [])
      }))
    }));
    box.innerHTML = freeLiveGroups.map((g, gIdx) => `
      <div class="live-grp-block">
        <div class="live-grp-title">${escapeHtml(g.name)} (${g.channels.length}台)</div>
        <div class="live-ch-pills">
          ${g.channels.map((ch, cIdx) => {
            const cntHtml = ch.urls.length > 1 ? `<span class="live-ch-cnt">${ch.urls.length}源</span>` : '';
            return `<button type="button" class="live-ch-pill" data-g="${gIdx}" data-c="${cIdx}" onclick="playFreeLiveChannel(${gIdx}, ${cIdx}, 0)">${escapeHtml(ch.name)}${cntHtml}</button>`;
          }).join('')}
        </div>
      </div>
    `).join('');
  } catch (e) {
    box.innerHTML = '<span class="muted-sm">体验频道加载失败，请稍后刷新</span>';
  }
}

function renderLiveSourceBar(gIdx, cIdx, ch, currentIdx) {
  const bar = document.getElementById('liveSourceBar');
  if (!bar) return;
  const chKey = `${gIdx}_${cIdx}`;
  const failedSet = failedLiveSrcMap[chKey] || new Set();
  bar.classList.remove('hidden');
  bar.innerHTML = `
    <span class="live-src-label">📡 ${escapeHtml(ch.name)} 线路 (${ch.urls.length}个 · 按加载速度自动排序)：</span>
    ${ch.urls.map((u, idx) => {
      const isCur = idx === currentIdx;
      const isFail = failedSet.has(idx);
      const st = getLiveUrlSpeedStat(u);
      const spdLabel = !isFail && st.speedMBs > 0 ? ` · ${st.speedMBs.toFixed(1)}M/s` : (!isFail && st.latencyMs < 9000 ? ` · ${st.latencyMs}ms` : '');
      const cls = isCur ? 'active' : (isFail ? 'failed' : '');
      return `<button type="button" class="live-src-btn ${cls}" onclick="playFreeLiveChannel(${gIdx}, ${cIdx}, ${idx}, true)">${isFail ? '✕ ' : ''}线路 ${idx + 1}${spdLabel}</button>`;
    }).join('')}
  `;
}

function stopFreeLivePlayer() {
  if (activeHls) {
    activeHls.destroy();
    activeHls = null;
  }
  const video = document.getElementById('liveVideoPlayer');
  if (video) {
    video.pause();
    video.onerror = null;
    video.onloadedmetadata = null;
    video.removeAttribute('src');
    video.load();
  }
  activeLiveChannel = null;
  document.querySelectorAll('.live-ch-pill').forEach(b => b.classList.remove('active'));
  document.getElementById('liveSourceBar')?.classList.add('hidden');
  const statusEl = document.getElementById('livePlayStatus');
  if (statusEl) statusEl.textContent = '选择频道开始试看';
  const overlay = document.getElementById('livePlayerOverlay');
  if (overlay) overlay.classList.remove('hidden');
  const ovTitle = document.getElementById('liveOverlayTitle');
  if (ovTitle) ovTitle.textContent = '点击下方任意体验频道立即播放';
  const ovSub = document.getElementById('liveOverlaySub');
  if (ovSub) ovSub.textContent = '已过滤不兼容源 · 多线路按真实加载速度自动排在最前';
}

function playFreeLiveChannel(gIdx, cIdx, urlIdx = 0, manual = false) {
  if (typeof closeVodModal === 'function') closeVodModal();
  if (typeof stopTutorialVideo === 'function') stopTutorialVideo();
  const ch = freeLiveGroups?.[gIdx]?.channels?.[cIdx];
  if (!ch || !ch.urls || ch.urls.length === 0) return;
  const chKey = `${gIdx}_${cIdx}`;
  if (!failedLiveSrcMap[chKey]) failedLiveSrcMap[chKey] = new Set();

  // 切换新频道时自动按最新实测加载速度把最快源排到第 1 位
  if (!manual && urlIdx === 0 && (!activeLiveChannel || activeLiveChannel.gIdx !== gIdx || activeLiveChannel.cIdx !== cIdx)) {
    ch.urls = sortChannelUrlsByRealSpeed(ch.urls);
    failedLiveSrcMap[chKey].clear();
  }
  if (manual) failedLiveSrcMap[chKey].delete(urlIdx);

  activeLiveChannel = { gIdx, cIdx, ch };
  activeLiveUrlIdx = urlIdx;

  document.querySelectorAll('.live-ch-pill').forEach(b => {
    b.classList.toggle('active', Number(b.dataset.g) === gIdx && Number(b.dataset.c) === cIdx);
  });
  renderLiveSourceBar(gIdx, cIdx, ch, urlIdx);

  const statusEl = document.getElementById('livePlayStatus');
  const overlay = document.getElementById('livePlayerOverlay');
  const ovTitle = document.getElementById('liveOverlayTitle');
  const ovSub = document.getElementById('liveOverlaySub');
  const video = document.getElementById('liveVideoPlayer');
  const streamUrl = ch.urls[urlIdx];
  const startTs = performance.now();

  if (statusEl) statusEl.textContent = `${ch.name} · 线路 ${urlIdx + 1}/${ch.urls.length}`;
  if (overlay) overlay.classList.add('hidden');

  if (activeHls) { activeHls.destroy(); activeHls = null; }
  video.pause();
  video.removeAttribute('src');

  const onPlayFail = () => {
    failedLiveSrcMap[chKey].add(urlIdx);
    markLiveUrlFailedStat(streamUrl);
    renderLiveSourceBar(gIdx, cIdx, ch, urlIdx);
    const nextUntried = ch.urls.findIndex((_, i) => !failedLiveSrcMap[chKey].has(i));
    if (!manual && nextUntried >= 0) {
      playFreeLiveChannel(gIdx, cIdx, nextUntried, false);
    } else {
      if (statusEl) statusEl.textContent = `${ch.name} · 线路 ${urlIdx + 1} 不可用`;
      if (overlay) overlay.classList.remove('hidden');
      if (ovTitle) ovTitle.textContent = `「${ch.name}」线路 ${urlIdx + 1} 暂不可播`;
      if (ovSub) ovSub.textContent = nextUntried >= 0
        ? '请点击下方其他可用线路切换，或导入 TVBox 畅看全部高清央卫视！'
        : '该频道的网页源受浏览器跨域限制，导入 TVBox 可 100% 流畅观看！';
    }
  };

  const tryPlay = () => {
    const p = video.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        video.muted = true;
        video.play().then(() => {
          showToast('已静音起播，点击播放器音量键可开启声音', 2800);
        }).catch(() => {
          showToast('请点击播放器中央的播放按钮开始观看', 2800);
        });
      });
    }
  };

  const canNativeHls = Boolean(video.canPlayType && video.canPlayType('application/vnd.apple.mpegurl'));

  if (typeof Hls !== 'undefined' && Hls.isSupported()) {
    const hls = new Hls({ maxBufferLength: 15, enableWorker: true, lowLatencyMode: false });
    activeHls = hls;
    let failed = false;
    let manifestLat = 0;
    let liveSamples = 0;

    hls.on(Hls.Events.MANIFEST_PARSED, () => {
      manifestLat = Math.max(15, Math.round(performance.now() - startTs));
      tryPlay();
    });
    // 实时测算直播源切片加载速度（剔除缓存），自动更新速度排行
    hls.on(Hls.Events.FRAG_LOADED, (_, data) => {
      if (liveSamples >= 5) return;
      const now = performance.now();
      const frag = data?.frag || {};
      const st = frag.stats || data?.stats || {};
      const fallbackBytes = st.loaded || st.total || 0;
      const fallbackMs = Math.max(15, (st.loading?.end || now) - (st.loading?.start || startTs));
      const check = inspectRealNetworkTransfer(frag.url, fallbackBytes, fallbackMs);
      if (check.valid) {
        liveSamples++;
        recordLiveSpeedSample(streamUrl, check.speedMBs, manifestLat || Math.round(now - startTs));
        renderLiveSourceBar(gIdx, cIdx, ch, urlIdx);
        const latest = getLiveUrlSpeedStat(streamUrl);
        if (statusEl && latest.speedMBs > 0) {
          statusEl.textContent = `${ch.name} · 线路 ${urlIdx + 1} · ${latest.speedMBs.toFixed(1)}M/s`;
        }
      }
    });
    hls.on(Hls.Events.ERROR, (_, errData) => {
      if (errData.fatal && !failed) {
        failed = true;
        hls.destroy();
        activeHls = null;
        onPlayFail();
      }
    });
    hls.loadSource(streamUrl);
    hls.attachMedia(video);
  } else if (canNativeHls) {
    video.src = streamUrl;
    video.onerror = onPlayFail;
    video.onloadedmetadata = () => {
      recordLiveSpeedSample(streamUrl, 0, Math.max(15, Math.round(performance.now() - startTs)));
      renderLiveSourceBar(gIdx, cIdx, ch, urlIdx);
      tryPlay();
    };
    tryPlay();
  } else {
    video.src = streamUrl;
    video.onerror = onPlayFail;
    tryPlay();
  }
}

function switchNextLiveSource() {
  if (!activeLiveChannel) return;
  const { gIdx, cIdx, ch } = activeLiveChannel;
  const nextIdx = (activeLiveUrlIdx + 1) % ch.urls.length;
  playFreeLiveChannel(gIdx, cIdx, nextIdx, true);
}

// ================= 直播会员自定义分类与频道编辑器（仅限官方默认频道库内增减） =================
let officialLiveCatalog = []; // [{ name, channels: [...] }]
let customLiveGroupsDraft = []; // [{ name, channels: [...] }]
let customLiveEnabled = false;
let openLivePickerIdx = -1;
let livePickerSearchText = '';

function isLiveMemberActive() {
  return Boolean(currentUser && (currentUser.is_admin_member || Number(currentUser.live_expire_at || 0) > Date.now()));
}

function syncUserLiveCustomState(user) {
  const lc = user?.live_config || user?.site_config?.liveConfig || null;
  if (lc && lc.enabled && Array.isArray(lc.groups) && lc.groups.length > 0) {
    customLiveEnabled = true;
    customLiveGroupsDraft = lc.groups.map(g => ({ name: g.name, channels: [...(g.channels || [])] }));
  } else {
    customLiveEnabled = false;
    customLiveGroupsDraft = [];
  }
  updateLiveCustomBadge();
  const wrap = document.getElementById('liveCustomEditorWrap');
  if (wrap && !wrap.classList.contains('hidden')) {
    renderLiveCustomEditor();
  }
}

function updateLiveCustomBadge() {
  const badge = document.getElementById('liveCustomStatusBadge');
  if (!badge) return;
  if (customLiveEnabled && customLiveGroupsDraft.length > 0) {
    const total = customLiveGroupsDraft.reduce((acc, g) => acc + (g.channels?.length || 0), 0);
    badge.textContent = `✅ 已定制 (${customLiveGroupsDraft.length}类 · ${total}台)`;
    badge.style.background = 'rgba(16,185,129,0.18)';
    badge.style.color = '#34d399';
  } else {
    badge.textContent = '官方默认顺序';
    badge.style.background = 'rgba(148,163,184,0.16)';
    badge.style.color = 'var(--muted)';
  }
}

async function ensureOfficialLiveCatalogLoaded() {
  if (officialLiveCatalog.length > 0) return officialLiveCatalog;
  try {
    const res = await fetch(API_BASE + '/api/live-catalog');
    const data = await res.json();
    if (res.ok && Array.isArray(data.groups)) {
      officialLiveCatalog = data.groups;
    }
  } catch (e) {}
  return officialLiveCatalog;
}

async function toggleLiveCustomEditor() {
  const wrap = document.getElementById('liveCustomEditorWrap');
  const btn = document.getElementById('toggleLiveCustomBtn');
  if (!wrap) return;
  const willOpen = wrap.classList.contains('hidden');
  wrap.classList.toggle('hidden', !willOpen);
  if (btn) btn.textContent = willOpen ? '收起定制 ▴' : '✏️ 定制我的频道';
  if (!willOpen) return;

  await ensureOfficialLiveCatalogLoaded();
  if (customLiveGroupsDraft.length === 0 && officialLiveCatalog.length > 0) {
    customLiveGroupsDraft = officialLiveCatalog.map(g => ({ name: g.name, channels: [...g.channels] }));
  }
  renderLiveCustomEditor();
}

function renderLiveCustomEditor() {
  const lockBox = document.getElementById('liveCustomGuestHint');
  const memberBox = document.getElementById('liveCustomMemberPanel');
  if (!lockBox || !memberBox) return;

  if (!isLiveMemberActive()) {
    lockBox.classList.remove('hidden');
    memberBox.classList.add('hidden');
    const authBtn = document.getElementById('liveCustomAuthBtn');
    if (authBtn) authBtn.textContent = currentUser ? '去开通会员' : '登录 / 注册送会员';
    return;
  }

  lockBox.classList.add('hidden');
  memberBox.classList.remove('hidden');

  const container = document.getElementById('customLiveGroupsBox');
  if (!container) return;
  if (customLiveGroupsDraft.length === 0) {
    container.innerHTML = '<p class="muted-sm">暂无分类，点击上方「+ 新增分类」或「↩️ 恢复官方默认」。</p>';
    return;
  }

  const allOfficialChannels = [];
  const seenCh = new Set();
  for (const og of officialLiveCatalog) {
    for (const c of (og.channels || [])) {
      if (!seenCh.has(c)) { seenCh.add(c); allOfficialChannels.push(c); }
    }
  }

  container.innerHTML = customLiveGroupsDraft.map((g, gIdx) => {
    const chs = g.channels || [];
    const chipsHtml = chs.map((ch, cIdx) => `
      <span class="cl-chip draggable" draggable="true" data-gidx="${gIdx}" data-cidx="${cIdx}" title="按住可直接拖动到任意位置"
        ondragstart="onClChipDragStart(event, ${gIdx}, ${cIdx})"
        ondragover="onClChipDragOver(event, ${gIdx}, ${cIdx})"
        ondragleave="onClChipDragLeave(event)"
        ondrop="onClChipDrop(event, ${gIdx}, ${cIdx})"
        ondragend="onClChipDragEnd(event)"
        ontouchstart="onClChipTouchStart(event, ${gIdx}, ${cIdx})"
        ontouchmove="onClChipTouchMove(event)"
        ontouchend="onClChipTouchEnd(event)">
        <span class="cl-drag-handle">⋮⋮</span>
        <span>${escapeHtml(ch)}</span>
        ${cIdx > 0 ? `<button type="button" class="cl-chip-act" title="一键置顶到首位" onclick="pinCustomLiveChTop(${gIdx}, ${cIdx})">⤒</button>` : ''}
        <button type="button" class="cl-chip-act del" title="移除" onclick="removeCustomLiveCh(${gIdx}, ${cIdx})">×</button>
      </span>
    `).join('');

    let pickerHtml = '';
    if (openLivePickerIdx === gIdx) {
      const q = livePickerSearchText.trim().toLowerCase();
      const filtered = allOfficialChannels.filter(c => !q || c.toLowerCase().includes(q));
      pickerHtml = `
        <div class="cl-picker-box">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:8px;">
            <span class="muted-sm">从官方默认频道库点选添加（仅限默认频道库内增减）：</span>
            <button type="button" class="btn-outline btn-xs" onclick="toggleCustomLivePicker(-1)">完成收起</button>
          </div>
          <input type="text" class="cl-picker-search" value="${escapeHtml(livePickerSearchText)}" placeholder="🔍 搜索频道，如 CCTV-5 / 江西卫视 / 湖南..." oninput="onLivePickerSearch(this.value)">
          <div class="custom-live-chips" style="max-height:160px;overflow-y:auto;">
            ${filtered.map(c => {
              const added = chs.includes(c);
              const safeC = escapeHtml(c).replace(/'/g, "\\'");
              return `<button type="button" class="cl-cand-btn ${added ? 'added' : ''}" onclick="toggleChannelInCustomGroup(${gIdx}, '${safeC}')">${added ? '✓ ' : '+ '}${escapeHtml(c)}</button>`;
            }).join('') || '<span class="muted-sm">未找到匹配的默认频道</span>'}
          </div>
        </div>
      `;
    }

    return `
      <div class="custom-live-group">
        <div class="custom-live-group-head">
          <div><b>${escapeHtml(g.name)}</b> <span class="muted-sm">(${chs.length} 台)</span></div>
          <div style="display:flex;gap:5px;flex-wrap:wrap;">
            ${gIdx > 0 ? `<button type="button" class="btn-outline btn-xs" onclick="moveCustomLiveGroup(${gIdx}, -1)">↑上移</button>` : ''}
            ${gIdx < customLiveGroupsDraft.length - 1 ? `<button type="button" class="btn-outline btn-xs" onclick="moveCustomLiveGroup(${gIdx}, 1)">↓下移</button>` : ''}
            <button type="button" class="btn-outline btn-xs" onclick="renameCustomLiveGroup(${gIdx})">改名</button>
            <button type="button" class="btn-outline btn-xs" style="color:#f87171;" onclick="deleteCustomLiveGroup(${gIdx})">删除</button>
          </div>
        </div>
        <div class="custom-live-chips">
          ${chipsHtml || '<span class="muted-sm">该分类下暂无频道</span>'}
          <button type="button" class="cl-add-trigger" onclick="toggleCustomLivePicker(${openLivePickerIdx === gIdx ? -1 : gIdx})">${openLivePickerIdx === gIdx ? '收起频道库' : '+ 添加频道'}</button>
        </div>
        ${pickerHtml}
      </div>
    `;
  }).join('');
}

function addCustomLiveGroup() {
  if (customLiveGroupsDraft.length >= 15) { showToast('最多支持创建 15 个自定义分类'); return; }
  const name = prompt('请输入新分类名称（如：家里常看 / 体育电影 / 地方卫视）：');
  if (!name || !name.trim()) return;
  const clean = name.trim().replace(/[,#]/g, '').slice(0, 20);
  if (!clean) return;
  customLiveGroupsDraft.unshift({ name: clean, channels: [] });
  openLivePickerIdx = 0;
  livePickerSearchText = '';
  renderLiveCustomEditor();
}

function renameCustomLiveGroup(gIdx) {
  const cur = customLiveGroupsDraft[gIdx];
  if (!cur) return;
  const next = prompt('请输入新的分类名称：', cur.name);
  if (!next || !next.trim()) return;
  cur.name = next.trim().replace(/[,#]/g, '').slice(0, 20);
  renderLiveCustomEditor();
}

function moveCustomLiveGroup(gIdx, delta) {
  const target = gIdx + delta;
  if (target < 0 || target >= customLiveGroupsDraft.length) return;
  [customLiveGroupsDraft[gIdx], customLiveGroupsDraft[target]] = [customLiveGroupsDraft[target], customLiveGroupsDraft[gIdx]];
  if (openLivePickerIdx === gIdx) openLivePickerIdx = target;
  renderLiveCustomEditor();
}

function deleteCustomLiveGroup(gIdx) {
  const cur = customLiveGroupsDraft[gIdx];
  if (!cur || !confirm(`确认删除分类「${cur.name}」？`)) return;
  customLiveGroupsDraft.splice(gIdx, 1);
  if (openLivePickerIdx === gIdx) openLivePickerIdx = -1;
  renderLiveCustomEditor();
}

function moveCustomLiveCh(gIdx, cIdx, delta) {
  const arr = customLiveGroupsDraft[gIdx]?.channels;
  if (!arr) return;
  const target = cIdx + delta;
  if (target < 0 || target >= arr.length) return;
  [arr[cIdx], arr[target]] = [arr[target], arr[cIdx]];
  renderLiveCustomEditor();
}

function removeCustomLiveCh(gIdx, cIdx) {
  customLiveGroupsDraft[gIdx]?.channels?.splice(cIdx, 1);
  renderLiveCustomEditor();
}

// ================= 定制直播频道：PC 鼠标拖拽 + 手机触控拖拽 + 一键置顶 =================
let clDragState = null;
let clTouchState = null;

function pinCustomLiveChTop(gIdx, cIdx) {
  const arr = customLiveGroupsDraft[gIdx]?.channels;
  if (!arr || cIdx <= 0 || cIdx >= arr.length) return;
  const [item] = arr.splice(cIdx, 1);
  arr.unshift(item);
  renderLiveCustomEditor();
}

function reorderCustomLiveCh(gIdx, fromIdx, toIdx) {
  const arr = customLiveGroupsDraft[gIdx]?.channels;
  if (!arr || fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= arr.length || toIdx >= arr.length) return;
  const [moved] = arr.splice(fromIdx, 1);
  arr.splice(toIdx, 0, moved);
  renderLiveCustomEditor();
}

function onClChipDragStart(e, gIdx, cIdx) {
  clDragState = { gIdx, cIdx };
  e.currentTarget.classList.add('dragging');
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', `${gIdx}:${cIdx}`); } catch (err) {}
  }
}

function onClChipDragOver(e, gIdx, cIdx) {
  if (!clDragState || clDragState.gIdx !== gIdx || clDragState.cIdx === cIdx) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
  e.currentTarget.classList.add('drag-over');
}

function onClChipDragLeave(e) {
  e.currentTarget.classList.remove('drag-over');
}

function onClChipDrop(e, gIdx, targetIdx) {
  e.preventDefault();
  e.currentTarget.classList.remove('drag-over');
  if (!clDragState || clDragState.gIdx !== gIdx || clDragState.cIdx === targetIdx) return;
  const fromIdx = clDragState.cIdx;
  clDragState = null;
  reorderCustomLiveCh(gIdx, fromIdx, targetIdx);
}

function onClChipDragEnd(e) {
  e.currentTarget.classList.remove('dragging');
  document.querySelectorAll('.cl-chip.drag-over').forEach(el => el.classList.remove('drag-over'));
  clDragState = null;
}

function onClChipTouchStart(e, gIdx, cIdx) {
  if (e.target && e.target.closest('button')) return;
  const t = e.touches && e.touches[0];
  if (!t) return;
  const chName = customLiveGroupsDraft[gIdx]?.channels?.[cIdx] || '';
  clTouchState = {
    gIdx,
    fromIdx: cIdx,
    toIdx: cIdx,
    startX: t.clientX,
    startY: t.clientY,
    moved: false,
    el: e.currentTarget,
    ghost: null,
    chName
  };
}

function onClChipTouchMove(e) {
  if (!clTouchState) return;
  const t = e.touches && e.touches[0];
  if (!t) return;
  const dx = Math.abs(t.clientX - clTouchState.startX);
  const dy = Math.abs(t.clientY - clTouchState.startY);
  if (!clTouchState.moved && dx < 8 && dy < 8) return;

  e.preventDefault();
  if (!clTouchState.moved) {
    clTouchState.moved = true;
    clTouchState.el.classList.add('dragging');
    const ghost = document.createElement('div');
    ghost.className = 'cl-touch-ghost';
    ghost.textContent = '↕ ' + clTouchState.chName;
    document.body.appendChild(ghost);
    clTouchState.ghost = ghost;
  }
  if (clTouchState.ghost) {
    clTouchState.ghost.style.left = t.clientX + 'px';
    clTouchState.ghost.style.top = t.clientY + 'px';
  }

  document.querySelectorAll('.cl-chip.drag-over').forEach(el => el.classList.remove('drag-over'));
  const hit = document.elementFromPoint(t.clientX, t.clientY)?.closest('.cl-chip.draggable');
  if (hit && Number(hit.dataset.gidx) === clTouchState.gIdx) {
    const tIdx = Number(hit.dataset.cidx);
    if (!Number.isNaN(tIdx)) {
      clTouchState.toIdx = tIdx;
      if (tIdx !== clTouchState.fromIdx) hit.classList.add('drag-over');
    }
  }
}

function onClChipTouchEnd() {
  if (!clTouchState) return;
  const { gIdx, fromIdx, toIdx, moved, el, ghost } = clTouchState;
  if (ghost && ghost.parentNode) ghost.parentNode.removeChild(ghost);
  if (el) el.classList.remove('dragging');
  document.querySelectorAll('.cl-chip.drag-over').forEach(n => n.classList.remove('drag-over'));
  clTouchState = null;
  if (moved && fromIdx !== toIdx) {
    reorderCustomLiveCh(gIdx, fromIdx, toIdx);
  }
}


function toggleCustomLivePicker(gIdx) {
  openLivePickerIdx = gIdx;
  livePickerSearchText = '';
  renderLiveCustomEditor();
}

function onLivePickerSearch(val) {
  livePickerSearchText = val || '';
  renderLiveCustomEditor();
  const inp = document.querySelector('.cl-picker-search');
  if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
}

function toggleChannelInCustomGroup(gIdx, chName) {
  const arr = customLiveGroupsDraft[gIdx]?.channels;
  if (!arr) return;
  const idx = arr.indexOf(chName);
  if (idx >= 0) arr.splice(idx, 1);
  else arr.push(chName);
  renderLiveCustomEditor();
}

async function saveCustomLiveConfig() {
  const token = localStorage.getItem('tvbox_token');
  if (!token) { showToast('请先登录'); openAuthModal(false); return; }
  const nonEmpty = customLiveGroupsDraft.filter(g => g.name && Array.isArray(g.channels) && g.channels.length > 0);
  if (nonEmpty.length === 0) { showToast('请至少在一个分类中添加频道后再保存'); return; }

  const btn = document.getElementById('saveCustomLiveBtn');
  if (btn) { btn.disabled = true; btn.textContent = '保存中...'; }
  try {
    const res = await fetch(API_BASE + '/api/save-live-config', {
      method: 'POST',
      headers: deviceHeaders({ 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token }),
      body: JSON.stringify({ enabled: true, groups: nonEmpty })
    });
    const data = await res.json();
    if (!res.ok) { showToast(data.error || '保存失败', 3000); return; }
    customLiveEnabled = true;
    customLiveGroupsDraft = data.liveConfig?.groups || nonEmpty;
    updateLiveCustomBadge();
    renderLiveCustomEditor();
    showToast(data.message || '专属直播清单已保存！重启 TVBox 生效', 3400);
  } catch (e) {
    showToast('网络异常，请重试');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '💾 保存并同步到 TVBox'; }
  }
}

async function resetCustomLiveConfig() {
  if (!confirm('确认恢复为官方默认直播分类与全部频道？')) return;
  const token = localStorage.getItem('tvbox_token');
  if (!token) return;
  try {
    const res = await fetch(API_BASE + '/api/save-live-config', {
      method: 'POST',
      headers: deviceHeaders({ 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token }),
      body: JSON.stringify({ reset: true })
    });
    const data = await res.json();
    if (!res.ok) { showToast(data.error || '重置失败'); return; }
    customLiveEnabled = false;
    await ensureOfficialLiveCatalogLoaded();
    customLiveGroupsDraft = officialLiveCatalog.map(g => ({ name: g.name, channels: [...g.channels] }));
    openLivePickerIdx = -1;
    updateLiveCustomBadge();
    renderLiveCustomEditor();
    showToast(data.message || '已恢复官方默认直播清单！', 3000);
  } catch (e) {
    showToast('网络异常');
  }
}

// ================= 点播页：内嵌式播放 + 个人实测均速排序 + 跨域无感自动接力 =================
let vodHotMovies = [];
let vodSearchResults = [];
let vodSearchMode = false;
let vodSearchTypeFilter = 'feature'; // 'feature' (正片) | 'short' (短剧)
let vodSearchKeyword = '';
const VOD_HOT_PAGE_SIZE = 10;
let vodHotShownCount = VOD_HOT_PAGE_SIZE;
let vodSearchPageSize = 10;
let vodSearchShownCount = 10;
let lastCloudOrderSig = '';
let lastCloudSyncTs = 0;
const verifiedSiteReportedSession = new Set();
let vodPreviewMinutes = 30;
let vodConvertDismissed = false;
let pendingDeepLinkVod = '';
let activeVodMovie = null;
let activeVodMovieIdx = -1;
let activeVodSourceIdx = 0;
let activeVodEpIdx = 0;
let activeVodHls = null;
let activeVodSiteKey = '';
let activeVodStreamUrl = '';
let vodLoadTimer = null;
let autoSaveOrderTimer = null;

const vodSpeedSamplesMap = new Map();

function isVodMemberActive() {
  return Boolean(currentUser && (currentUser.is_admin_member || Number(currentUser.vod_expire_at || 0) > Date.now()));
}
function isWebVodUnlimited() {
  return Boolean(vodWebFreeOpen || isVodMemberActive());
}

function updateWebLiveSubtitle() {
  const el = document.getElementById('webLiveSubtitle');
  if (!el) return;
  el.textContent = `网页端精选 TOP ${webLiveMaxChannels} 热门频道在线畅看，完整频道请在 TVBox 观看。`;
}

function getDailyVodStorageKey() {
  return 'tvbox_vod_daily_' + getBeijingDateStr();
}

function getDailyWatchedVodIds() {
  try {
    const raw = localStorage.getItem(getDailyVodStorageKey());
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch (e) {
    return [];
  }
}

function recordDailyWatchedVodId(movieKey) {
  if (!movieKey) return getDailyWatchedVodIds();
  const list = getDailyWatchedVodIds();
  if (!list.includes(movieKey)) {
    list.push(movieKey);
    try {
      localStorage.setItem(getDailyVodStorageKey(), JSON.stringify(list));
    } catch (e) {}
  }
  return list;
}

function updateVodPreviewRuleText() {
  const el = document.getElementById('vodPreviewRuleText');
  if (!el) return;
  const parts = [];
  if (vodPreviewMinutes > 0) parts.push(`单片试看前 ${vodPreviewMinutes} 分钟`);
  if (vodDailyFreeLimit > 0) {
    const used = getDailyWatchedVodIds().length;
    const rem = Math.max(0, vodDailyFreeLimit - used);
    parts.push(`每天最多免费看 ${vodDailyFreeLimit} 支（今日剩 ${rem} 支）`);
  }
  if (vodWebFreeOpen && !isVodMemberActive()) {
    el.textContent = '免登录高清直看 · 自动跳过片头片尾 · 免费注册可同步多端观看进度';
  } else if (!isWebVodUnlimited() && (vodPreviewMinutes > 0 || vodDailyFreeLimit > 0)) {
    const used = getDailyWatchedVodIds().length;
    const rem = Math.max(0, vodDailyFreeLimit - used);
    el.textContent = `点击海报播放 · 游客每天可试看${vodPreviewMinutes}分钟X${vodDailyFreeLimit}支(剩${rem}支)，会员不限`;
  } else {
    el.textContent = '点击海报播放，自动按您家宽带均速排序';
  }
}

// ================= 自定义订阅地址弹窗逻辑 =================
function openCustomTokenModal() {
  if (!currentUser) {
    showToast('请先登录账号');
    openAuthModal(false);
    return;
  }
  const modal = document.getElementById('customTokenModal');
  const inp = document.getElementById('customTokenInput');
  const msg = document.getElementById('customTokenMsg');
  const tip = document.getElementById('customTokenCooldownTip');
  const btn = document.getElementById('confirmCustomTokenBtn');
  if (!modal || !inp) return;

  inp.value = currentUser.token || '';
  msg.textContent = '';
  updateCustomTokenPreview();

  const cdDays = Number(currentUser.token_change_days ?? tokenChangeDays ?? 90);
  const nextAt = Number(currentUser.next_token_change_at || 0);
  const now = Date.now();
  if (cdDays > 0 && nextAt > now) {
    const remDays = Math.ceil((nextAt - now) / (24 * 3600 * 1000));
    tip.textContent = `⏳ 每 ${cdDays} 天可修改一次，您还需等待 ${remDays} 天（${formatDate(nextAt)} 后可再次修改）。`;
    if (btn) btn.disabled = true;
  } else {
    tip.textContent = cdDays > 0
      ? `⏳ 规则：6~10 位字母或数字（纯字母/纯数字/组合均可），每 ${cdDays} 天可修改一次。`
      : '⏳ 规则：6~10 位字母或数字（纯字母/纯数字/组合均可）。';
    if (btn) btn.disabled = false;
  }
  modal.classList.remove('hidden');
}

function updateCustomTokenPreview() {
  const inp = document.getElementById('customTokenInput');
  const prev = document.getElementById('customTokenPreview');
  if (!inp || !prev) return;
  const val = inp.value.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  prev.textContent = `${API_BASE}/s/${val || '------'}`;
}

async function submitCustomToken() {
  const token = localStorage.getItem('tvbox_token');
  if (!token) { openAuthModal(false); return; }
  const inp = document.getElementById('customTokenInput');
  const msg = document.getElementById('customTokenMsg');
  const btn = document.getElementById('confirmCustomTokenBtn');
  const raw = (inp?.value || '').trim().toLowerCase();

  msg.style.color = '#ef4444';
  if (!/^[a-z0-9]{6,10}$/.test(raw)) {
    msg.textContent = '请输入 6~10 位英文字母或数字（纯字母/纯数字/组合均可）';
    return;
  }
  if (currentUser && raw === String(currentUser.token || '').toLowerCase()) {
    msg.textContent = '新地址与当前相同，无需修改';
    return;
  }

  const cdDays = Number(currentUser?.token_change_days ?? tokenChangeDays ?? 90);
  const confirmTip = cdDays > 0
    ? `确认将专属订阅地址修改为 ${API_BASE}/s/${raw} ？\n旧地址将立即失效，且未来 ${cdDays} 天内不可再次修改。`
    : `确认将专属订阅地址修改为 ${API_BASE}/s/${raw} ？旧地址将立即失效。`;
  if (!confirm(confirmTip)) return;

  btn.disabled = true;
  btn.textContent = '正在提交...';
  msg.textContent = '';
  try {
    const res = await fetch(API_BASE + '/api/profile/custom-token', {
      method: 'POST',
      headers: deviceHeaders({ 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token }),
      body: JSON.stringify({ customToken: raw })
    });
    const data = await res.json();
    if (!res.ok) {
      msg.textContent = data.error || '修改失败';
      btn.disabled = false;
      btn.textContent = '确认修改订阅地址';
      return;
    }
    localStorage.setItem('tvbox_token', data.token);
    msg.style.color = '#10b981';
    msg.textContent = '✅ ' + (data.message || '修改成功！');
    showToast('🎉 专属订阅地址已更新为 /s/' + data.token, 3500);
    await checkLoginState();
    setTimeout(() => {
      document.getElementById('customTokenModal').classList.add('hidden');
      btn.disabled = false;
      btn.textContent = '确认修改订阅地址';
    }, 900);
  } catch (e) {
    msg.textContent = '网络异常，请稍后重试';
    btn.disabled = false;
    btn.textContent = '确认修改订阅地址';
  }
}

function autoSyncUserOrderQuietly(force = false) {
  const token = localStorage.getItem('tvbox_token');
  if (!token) return;
  clearTimeout(autoSaveOrderTimer);
  autoSaveOrderTimer = setTimeout(async () => {
    try {
      const tagRank = document.getElementById('optTagRank')?.checked ?? true;
      const showSpeed = document.getElementById('optShowSpeed')?.checked ?? false;
      const siteOrder = getSortedSitesForView('tvbox').map(s => s.rawKey);
      const webOrder = getSortedSitesForView('web').map(s => s.rawKey);
      if (siteOrder.length === 0) return;

      // D1 写节流：仅当平台排序名次真正发生变化，或距上次同步超 10 分钟时才写云端（支撑数万会员无压力）
      const sig = `${siteOrder.join(',')}|${webOrder.join(',')}|${tagRank ? 1 : 0}|${showSpeed ? 1 : 0}`;
      const now = Date.now();
      if (!force && sig === lastCloudOrderSig && (now - lastCloudSyncTs < 10 * 60 * 1000)) {
        return;
      }

      const res = await fetch(API_BASE + '/api/save-order', {
        method: 'POST',
        headers: deviceHeaders({ 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token }),
        body: JSON.stringify({ siteOrder, webOrder, metrics: personalVodMetrics, tagRank, showSpeed })
      });
      if (res.ok) {
        lastCloudOrderSig = sig;
        lastCloudSyncTs = now;
      }
    } catch (e) {}
  }, 3000);
}

// 用户成功点播后登记该平台进入「可用保护名单」（防工作流海外机房误杀；每站每会话仅发 1 次）
function reportSiteVerifiedPlayable(rawKey) {
  const rk = stripSiteKeyMaskClient(rawKey);
  if (!rk || verifiedSiteReportedSession.has(rk)) return;
  verifiedSiteReportedSession.add(rk);
  fetch(API_BASE + '/api/vod-web-report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ siteKey: rk, verified: true })
  }).catch(() => {});
}

function isShortDramaMovie(m) {
  return m?.category === 'short' || /短剧|微剧/.test(String(m?.type || ''));
}

function getCurrentVodList() {
  if (!vodSearchMode) return vodHotMovies;
  return vodSearchResults.filter(m => vodSearchTypeFilter === 'short' ? isShortDramaMovie(m) : !isShortDramaMovie(m));
}

function classifyMovieTypeClient(m) {
  const rawType = String(m.type || '');
  if (m.category === 'short' || /短剧|微剧/.test(rawType)) {
    return { category: 'short', label: '📱 短剧' };
  }
  const remarks = String(m.remarks || '');
  const epNames = (m.sources || []).flatMap(s => (s.episodes || []).map(e => String(e.name || '')));
  const txt = `${remarks} ${epNames.join(' ')}`;
  if (txt.includes('集')) return { category: 'tv', label: '📺 电视剧' };
  if (txt.includes('正片')) return { category: 'movie', label: '🎬 电影' };
  return m.category === 'movie' ? { category: 'movie', label: '🎬 电影' } : { category: 'tv', label: '📺 电视剧' };
}

function updateVodLoadMoreBar(totalLen, shownLen) {
  const wrap = document.getElementById('vodLoadMoreWrap');
  const btn = document.getElementById('vodLoadMoreBtn');
  if (!wrap || !btn) return;
  if (totalLen > shownLen) {
    const rem = totalLen - shownLen;
    if (vodSearchMode) {
      const step = Math.min(vodSearchPageSize, rem);
      btn.textContent = `👇 加载更多（再显示 ${step} 部 · 剩余 ${rem} 部）`;
      btn.title = '';
    } else {
      const step = Math.min(VOD_HOT_PAGE_SIZE, rem);
      btn.textContent = '更多豆瓣热播...';
      btn.title = `再显示 ${step} 部（剩余 ${rem} 部）`;
    }
    wrap.classList.remove('hidden');
  } else {
    wrap.classList.add('hidden');
  }
}

function loadMoreVodSearchResults() {
  if (vodSearchMode) {
    const listLen = getCurrentVodList().length;
    vodSearchShownCount = Math.min(listLen, vodSearchShownCount + vodSearchPageSize);
  } else {
    vodHotShownCount = Math.min(vodHotMovies.length, vodHotShownCount + VOD_HOT_PAGE_SIZE);
  }
  renderVodHotGrid();
}

function renderVodHotGrid() {
  const grid = document.getElementById('vodHotGrid');
  if (!grid) return;
  const fullList = getCurrentVodList();
  if (!Array.isArray(fullList) || fullList.length === 0) {
    updateVodLoadMoreBar(0, 0);
    if (vodSearchMode) {
      grid.innerHTML = '<div class="card muted-sm" style="grid-column:1/-1;text-align:center;padding:28px;">未搜到匹配的影片，请尝试缩短或更换关键词（如只输片名核心字）</div>';
    }
    return;
  }
  const visibleList = vodSearchMode ? fullList.slice(0, vodSearchShownCount) : fullList.slice(0, vodHotShownCount);
  applySmartVodGridLayout(grid, visibleList.length);
  updateVodLoadMoreBar(fullList.length, visibleList.length);
  grid.innerHTML = visibleList.map((m, idx) => {
    const rateBadge = m.rate ? `⭐ ${m.rate}` : (m.remarks || '');
    const cls = classifyMovieTypeClient(m);
    const isPlaying = idx === activeVodMovieIdx;
    const totalCnt = (m.sources || []).length;
    return `
    <div class="vod-card ${isPlaying ? 'playing' : ''}" onclick="openVodMovie(${idx})">
      <div class="vod-poster-wrap">
        <img src="${escapeHtml(m.pic)}" alt="${escapeHtml(m.title)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.opacity='0.2'">
        ${isPlaying ? '<span class="vod-playing-pill">▶ 正在播放</span>' : ''}
        ${rateBadge ? `<span class="vod-remarks-tag">${escapeHtml(rateBadge)}</span>` : ''}
        <span class="vod-lines-tag">⚡ ${totalCnt}条路线</span>
      </div>
      <div class="vod-card-info">
        <div class="vod-card-title" title="${escapeHtml(m.title)}">${escapeHtml(m.title)}</div>
        <div class="vod-card-sub">${escapeHtml([cls.label, m.year, m.remarks && m.rate ? m.remarks : ''].filter(Boolean).join(' · '))}</div>
      </div>
    </div>`;
  }).join('');
}

async function runVodSearch() {
  const input = document.getElementById('vodSearchInput');
  const wd = (input?.value || '').trim();
  if (wd.length < 2) {
    showToast('请至少输入 2 个字再搜索', 2400);
    input?.focus();
    return;
  }

  const token = localStorage.getItem('tvbox_token');
  if (!token && !vodWebFreeOpen) {
    showToast(`登录后即可全网搜片与短剧（新客注册赠送 ${currentTrialDays} 天会员）`, 3200);
    openAuthModal(false);
    return;
  }

  // 发起新搜索时立即停止并收起正在播放的窗口，让新搜索结果直接呈现在顶部
  closeVodModal();
  document.getElementById('vodLoadMoreWrap')?.classList.add('hidden');

  const btn = document.getElementById('vodSearchBtn');
  const resetBtn = document.getElementById('vodSearchResetBtn');
  const banner = document.getElementById('vodSearchBanner');
  const bannerTxt = document.getElementById('vodSearchBannerText');
  const grid = document.getElementById('vodHotGrid');

  if (btn) { btn.disabled = true; btn.textContent = '搜片中...'; }
  if (grid) {
    grid.innerHTML = `<div class="card muted-sm" style="grid-column:1/-1;text-align:center;padding:28px;">🔍 正在全平台并发检索「${escapeHtml(wd)}」...</div>`;
  }

  try {
    const res = await fetch(API_BASE + '/api/vod-search?wd=' + encodeURIComponent(wd), token ? {
      headers: { 'Authorization': 'Bearer ' + token }
    } : {});
    const data = await res.json();
    if (res.status === 401) {
      showToast(data.error || '请重新登录后再搜索', 3000);
      openAuthModal(false);
      renderVodHotGrid();
      return;
    }
    if (!res.ok) {
      showToast(data.error || '搜索失败，请稍后重试', 3000);
      renderVodHotGrid();
      return;
    }

    if (data.previewMinutes !== undefined) {
      vodPreviewMinutes = Number(data.previewMinutes);
    }
    if (data.dailyFreeLimit !== undefined) {
      vodDailyFreeLimit = Number(data.dailyFreeLimit);
    }
    updateVodPreviewRuleText();
    vodSearchMode = true;
    vodSearchKeyword = wd;
    vodSearchResults = Array.isArray(data.movies) ? data.movies : [];
    const featureCnt = vodSearchResults.filter(m => !isShortDramaMovie(m)).length;
    const shortCnt = vodSearchResults.length - featureCnt;
    // 默认展示「正片」，仅当正片为 0 且有短剧时自动切到短剧
    vodSearchTypeFilter = (featureCnt === 0 && shortCnt > 0) ? 'short' : 'feature';
    document.querySelectorAll('#vodSearchTypeTabs .seg-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.stype === vodSearchTypeFilter);
    });
    const cfEl = document.getElementById('vodCntFeature'); if (cfEl) cfEl.textContent = String(featureCnt);
    const csEl = document.getElementById('vodCntShort'); if (csEl) csEl.textContent = String(shortCnt);

    vodSearchPageSize = Math.max(1, Number(data.pageSize || vodHotMovies.length || 10));
    vodSearchShownCount = vodSearchPageSize;
    activeVodMovieIdx = -1;

    if (resetBtn) resetBtn.classList.remove('hidden');
    if (banner) banner.classList.remove('hidden');
    if (bannerTxt) {
      const cacheTag = data.cached ? ' · 秒级缓存' : '';
      bannerTxt.textContent = `🔍 「${wd}」共找到 ${featureCnt} 部正片 / ${shortCnt} 部短剧${cacheTag}`;
    }
    renderVodHotGrid();
  } catch (e) {
    showToast('搜索网络异常，请稍后重试', 2800);
    renderVodHotGrid();
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '搜片'; }
  }
}

function exitVodSearchMode() {
  closeVodModal();
  vodSearchMode = false;
  vodSearchKeyword = '';
  vodSearchResults = [];
  vodHotShownCount = VOD_HOT_PAGE_SIZE;
  activeVodMovieIdx = -1;
  const input = document.getElementById('vodSearchInput');
  if (input) input.value = '';
  document.getElementById('vodSearchResetBtn')?.classList.add('hidden');
  document.getElementById('vodSearchBanner')?.classList.add('hidden');
  document.getElementById('vodLoadMoreWrap')?.classList.add('hidden');
  renderVodHotGrid();
}


// ================= SEO 与社交直达路由（?tab=speed&vod=片名 / ?tab=channels） =================
function handleInitialUrlRoute() {
  try {
    const sp = new URLSearchParams(location.search);
    const rawTab = sp.get('tab');
    const tabAliasMap = { speed: 'vod', channels: 'live', install: 'guide', plans: 'home', tv: 'home' };
    const tab = tabAliasMap[rawTab] || rawTab;
    const vod = (sp.get('vod') || '').trim();
    const openBarter = sp.get('barter') === '1';
    if (vod) {
      pendingDeepLinkVod = vod;
      switchView('vod');
      return;
    }
    if (openBarter) {
      switchView('home');
      setTimeout(() => { if (typeof openBarterModal === 'function') openBarterModal(); }, 250);
      return;
    }
    if (tab && ['home', 'vod', 'live', 'guide', 'mine'].includes(tab)) {
      switchView(tab);
    } else {
      scheduleSilentSiteCalibration(false);
    }
  } catch (e) {}
}

function tryConsumeDeepLinkVod() {
  if (!pendingDeepLinkVod) return;
  const kw = pendingDeepLinkVod;
  pendingDeepLinkVod = '';
  const low = kw.toLowerCase();
  const hotIdx = vodHotMovies.findIndex(m => String(m.title || '').toLowerCase() === low || String(m.title || '').toLowerCase().includes(low));
  if (hotIdx >= 0) {
    if (hotIdx >= vodHotShownCount) {
      vodHotShownCount = Math.ceil((hotIdx + 1) / VOD_HOT_PAGE_SIZE) * VOD_HOT_PAGE_SIZE;
      renderVodHotGrid();
    }
    openVodMovie(hotIdx);
    return;
  }
  const inp = document.getElementById('vodSearchInput');
  if (inp) inp.value = kw;
  if (vodWebFreeOpen || localStorage.getItem('tvbox_token')) {
    runVodSearch();
  } else {
    showToast(`正在查看「${kw}」，登录后即可全网搜片播放`, 3400);
  }
}

function shareCurrentVodMovie() {
  if (!activeVodMovie || !activeVodMovie.title) return;
  const title = activeVodMovie.title;
  const u = new URL('https://898598.xyz/');
  u.searchParams.set('tab', 'vod');
  u.searchParams.set('vod', title);
  if (currentUser && currentUser.invite_code) {
    u.searchParams.set('ref', currentUser.invite_code);
  }
  const shareUrl = u.toString().replace(/^https?:\/\//i, '');
  const text = `🎬 正在看《${title}》高清在线播放\n👉 ${shareUrl}\n（复制上方网址到手机浏览器打开）`;
  const btn = document.getElementById('shareVodBtn');
  copyText(text, btn);
}

async function loadVodHotMovies() {
  const grid = document.getElementById('vodHotGrid');
  if (!grid) return;
  try {
    const tokH = localStorage.getItem('tvbox_token');
    const res = await fetch(API_BASE + '/api/vod-hot', tokH ? { headers: { 'Authorization': 'Bearer ' + tokH } } : {});
    const data = await res.json();
    if (data.previewMinutes !== undefined) {
      vodPreviewMinutes = Number(data.previewMinutes);
    }
    if (data.dailyFreeLimit !== undefined) {
      vodDailyFreeLimit = Number(data.dailyFreeLimit);
    }
    updateVodPreviewRuleText();
    if (!res.ok || !Array.isArray(data.movies) || data.movies.length === 0) {
      grid.innerHTML = '<div class="card muted-sm" style="grid-column:1/-1;text-align:center;padding:24px;">热门影片暂未同步，管理员可在后台点击刷新</div>';
      return;
    }
    vodHotMovies = data.movies;
    vodHotShownCount = VOD_HOT_PAGE_SIZE;
    renderVodHotGrid();
    tryConsumeDeepLinkVod();
    if (document.getElementById('view-vod')?.classList.contains('active')) {
      scheduleSilentSiteCalibration(false);
    }
  } catch (e) {
    grid.innerHTML = '<div class="card muted-sm" style="grid-column:1/-1;text-align:center;padding:24px;">热门影片加载失败，请稍后刷新</div>';
  }
}

function getSortedMovieSourcesForWeb(movie) {
  return [...(movie.sources || [])]
    .map((src, idx) => ({
      ...src,
      rawKey: src.rawKey || stripSiteKeyMaskClient(src.siteKey),
      _defaultRank: Number(src.defaultRank || (idx + 1))
    }))
    .sort((a, b) => compareForWeb(a.rawKey, b.rawKey, a._defaultRank, b._defaultRank));
}

function resortActiveMovieSourcesForWeb() {
  if (!activeVodMovie || !Array.isArray(activeVodMovie.sortedSources)) return;
  activeVodMovie.sortedSources.sort((a, b) => compareForWeb(a.rawKey, b.rawKey, a._defaultRank || 9999, b._defaultRank || 9999));
  const newIdx = activeVodMovie.sortedSources.findIndex(s => s.siteKey === activeVodSiteKey);
  if (newIdx >= 0) activeVodSourceIdx = newIdx;
}

function inspectRealNetworkTransfer(fragUrl, fallbackBytes, fallbackMs) {
  let realBytes = Number(fallbackBytes || 0);
  let realMs = Number(fallbackMs || 0);

  if (fragUrl && typeof performance !== 'undefined' && typeof performance.getEntriesByName === 'function') {
    const entries = performance.getEntriesByName(fragUrl);
    if (entries && entries.length > 0) {
      const ent = entries[entries.length - 1];
      if (typeof ent.transferSize === 'number') {
        if (ent.transferSize === 0 && (ent.decodedBodySize > 0 || ent.duration < 80)) {
          return { valid: false, reason: 'browser_cache' };
        }
        if (ent.transferSize > 0) realBytes = ent.transferSize;
      }
      if (ent.responseEnd > 0 && ent.requestStart > 0 && ent.responseEnd > ent.requestStart) {
        realMs = ent.responseEnd - ent.requestStart;
      }
    }
  }
  if (realBytes < 64 * 1024) return { valid: false, reason: 'too_small' };
  const safeMs = Math.max(15, realMs);
  let speedMBs = (realBytes / (1024 * 1024)) / (safeMs / 1000);
  if (safeMs < 25 && speedMBs > 25) return { valid: false, reason: 'fast_local_cache' };
  speedMBs = Math.min(35, Math.max(0.05, speedMBs));
  return { valid: true, speedMBs, realBytes, realMs: safeMs };
}

function recordVodNetworkSample(rawKey, speedMBs, latencyMs, weight = 1.0, isSeek = false) {
  const rk = stripSiteKeyMaskClient(rawKey);
  if (!rk) return;
  let bucket = vodSpeedSamplesMap.get(rk);
  if (!bucket) {
    bucket = { samples: [], avgSpeedMBs: 0, avgLatencyMs: 9999 };
    vodSpeedSamplesMap.set(rk, bucket);
  }
  bucket.samples.push({
    speedMBs: Number(speedMBs),
    latencyMs: Math.max(10, Math.round(Number(latencyMs || 100))),
    weight: Number(weight || 1.0),
    isSeek: Boolean(isSeek),
    ts: Date.now()
  });
  if (bucket.samples.length > 8) bucket.samples.shift();

  let calcList = [...bucket.samples];
  if (calcList.length >= 4) {
    calcList.sort((a, b) => a.speedMBs - b.speedMBs);
    calcList.pop();
    if (calcList.length >= 4) calcList.shift();
  }
  let wSum = 0, spdSum = 0, latSum = 0;
  for (const it of calcList) {
    wSum += it.weight;
    spdSum += it.speedMBs * it.weight;
    latSum += it.latencyMs * it.weight;
  }
  const sessionAvgSpeed = wSum > 0 ? (spdSum / wSum) : speedMBs;
  const sessionAvgLat = wSum > 0 ? Math.round(latSum / wSum) : Math.round(latencyMs);
  bucket.avgSpeedMBs = sessionAvgSpeed;
  bucket.avgLatencyMs = sessionAvgLat;

  // 长期指数加权平均（EMA）：保留历史长期表现（65%），融合本次实测均速（35%），越播越准且能感知近期波动
  const prevM = getSiteMetric(rk);
  const prevSpeed = Number(prevM.speedMBs || 0);
  const prevLat = Number(prevM.latencyMs || 9999);
  const prevCnt = Number(prevM.sampleCount || 0);
  const blendedSpeed = prevSpeed > 0 && prevCnt > 0
    ? (prevSpeed * 0.65 + sessionAvgSpeed * 0.35)
    : sessionAvgSpeed;
  const blendedLat = prevLat < 9000 && prevCnt > 0
    ? Math.round(prevLat * 0.65 + sessionAvgLat * 0.35)
    : sessionAvgLat;

  setSiteMetric(rk, {
    webState: 'ok',
    speedMBs: Number(blendedSpeed.toFixed(2)),
    latencyMs: blendedLat,
    sampleCount: prevCnt + 1
  });
  persistPersonalVodState();
  autoSyncUserOrderQuietly();
  renderSiteList();
  renderVodLinePillsOnly();
}

function renderVodLinePillsOnly() {
  if (!activeVodMovie) return;
  const sources = activeVodMovie.sortedSources || [];
  const lineBox = document.getElementById('vodLinePills');
  if (!lineBox) return;

  const tagRank = document.getElementById('optTagRank')?.checked ?? true;
  let webRank = 0;
  let corsCount = 0;

  lineBox.innerHTML = sources.map((s) => {
    const isCur = s.siteKey === activeVodSiteKey;
    const m = getSiteMetric(s.rawKey);
    const bucket = vodSpeedSamplesMap.get(s.rawKey);
    const baseName = cleanBaseSiteName(s.siteName);

    let displayTitle = baseName;
    let tag = '';
    let extraCls = '';

    if (s._liveState === 'testing') {
      tag = ' · 连接中…';
    } else if (s._liveState === 'seeking') {
      webRank++;
      if (tagRank) displayTitle = `${baseName}${String(webRank).padStart(2, '0')}`;
      tag = m.speedMBs > 0 ? ` · ${m.speedMBs.toFixed(1)}M/s(校准中)` : ' · 拖动测速中…';
    } else if (m.webState === 'ok') {
      webRank++;
      if (tagRank) displayTitle = `${baseName}${String(webRank).padStart(2, '0')}`;
      tag = m.speedMBs > 0 ? ` · ${m.speedMBs.toFixed(1)}M/s` : (m.latencyMs < 9000 ? ` · ${m.latencyMs}ms` : ' · 流畅');
    } else if (m.webState === 'web_ready') {
      webRank++;
      if (tagRank) displayTitle = `${baseName}${String(webRank).padStart(2, '0')}`;
      tag = m.probeMs < 9000 ? ` · ${m.probeMs}ms` : ' · 网页可播';
    } else if (m.webState === 'cors') {
      corsCount++;
      tag = ' · 📺仅电视';
      extraCls = ' cors-only';
    } else if (m.webState === 'timeout') {
      tag = ' · 超时';
      extraCls = ' failed';
    }

    const hint = bucket && bucket.samples.length > 0
      ? `个人已采样 ${bucket.samples.length} 个真实网络切片（已剔除本地缓存）`
      : (m.webState === 'cors' ? '浏览器跨域受限，导入 TVBox 电视端可直接畅看' : '点击播放自动按您家宽带测速排序');

    return `<button type="button" title="${hint}" class="live-ch-pill ${isCur ? 'active' : ''}${extraCls}" onclick="selectVodSourceByKey('${escapeHtml(s.siteKey)}', true)">${escapeHtml(displayTitle)}${tag}</button>`;
  }).join('');

  const tvHint = document.getElementById('vodTvboxOnlyHint');
  if (tvHint) {
    tvHint.textContent = corsCount > 0
      ? `共 ${sources.length} 条路线（末尾 ${corsCount} 条浏览器受限，TVBox 电视端全部可用）`
      : `共 ${sources.length} 条路线（均已按您家宽带排序）`;
  }
}

function openVodMovie(idx) {
  const m = getCurrentVodList()[idx];
  if (!m) return;
  openVodMovieObject(m, idx);
}

async function openVodMovieObject(m, idx = -1) {
  if (!currentUser && localStorage.getItem('tvbox_token')) {
    hydrateCachedUserForToken();
    if (!currentUser && checkLoginPromise) {
      await Promise.race([checkLoginPromise, new Promise(r => setTimeout(r, 1500))]);
    }
  }
  if (typeof stopFreeLivePlayer === 'function') stopFreeLivePlayer();
  if (typeof stopTutorialVideo === 'function') stopTutorialVideo();
  if (!m) return;
  activeVodMovieIdx = idx;

  const sources = getSortedMovieSourcesForWeb(m);
  activeVodMovie = { ...m, sortedSources: sources };
  activeVodSourceIdx = 0;
  activeVodSiteKey = sources[0]?.siteKey || '';
  const savedProg = getVodWatchProgress(m.id || m.title);
  activeVodEpIdx = savedProg ? Number(savedProg.epIdx || 0) : 0;

  const cls = classifyMovieTypeClient(m);
  document.getElementById('vodModalTitle').textContent = m.title;
  document.getElementById('vodModalMeta').textContent = [cls.label, m.year, m.remarks].filter(Boolean).join(' · ') || '高清路线';
  renderVodBlurbWithMore(m.blurb || '自动优选最快路线，遇异常无缝切换。');
  vodConvertDismissed = false;
  document.getElementById('vodConvertBar')?.classList.add('hidden');
  document.getElementById('vodLimitOverlay')?.classList.add('hidden');
  document.getElementById('vodTvOnlyOverlay')?.classList.add('hidden');
  try {
    const u = new URL(location.href);
    u.searchParams.set('tab', 'vod');
    u.searchParams.set('vod', m.title);
    history.replaceState(null, '', u.pathname + u.search);
  } catch (e) {}

  const stage = document.getElementById('vodInlineStage');
  const timerBadge = document.getElementById('vodPreviewTimerBadge');
  const movieKey = String(m.id || m.title || idx);

  if (!isWebVodUnlimited() && vodDailyFreeLimit > 0) {
    const watched = getDailyWatchedVodIds();
    if (!watched.includes(movieKey) && watched.length >= vodDailyFreeLimit) {
      if (activeVodHls) { activeVodHls.destroy(); activeVodHls = null; }
      const video = document.getElementById('vodVideoPlayer');
      if (video) { video.pause(); video.removeAttribute('src'); video.load(); }
      if (timerBadge) {
        timerBadge.className = 'badge expired';
        timerBadge.textContent = `🚫 今日已看 ${watched.length}/${vodDailyFreeLimit} 支`;
      }
      document.getElementById('vodLimitTitle').textContent = `今日免费观影已达上限（每天最多 ${vodDailyFreeLimit} 支影片）`;
      document.getElementById('vodLimitSub').textContent = '开通点播会员即可不限支数、不限时长畅看全网高清大片，还支持导入 TVBox 电视大屏！';
      document.getElementById('vodLimitOverlay')?.classList.remove('hidden');
      if (stage) {
        stage.classList.remove('hidden');
        stage.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      renderVodHotGrid();
      updateVodPreviewRuleText();
      return;
    }
    recordDailyWatchedVodId(movieKey);
    updateVodPreviewRuleText();
    // 服务端轻量 IP 校验（防清缓存/无痕模式绕过每日支数上限）
    fetch(API_BASE + '/api/vod-quota/check', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(localStorage.getItem('tvbox_token') ? { 'Authorization': 'Bearer ' + localStorage.getItem('tvbox_token') } : {})
      },
      body: JSON.stringify({ movieId: movieKey })
    }).then(r => r.json()).then(q => {
      if (q && q.ok && q.allowed === false && !isWebVodUnlimited()) {
        const video = document.getElementById('vodVideoPlayer');
        if (video) { video.pause(); video.removeAttribute('src'); video.load(); }
        if (activeVodHls) { activeVodHls.destroy(); activeVodHls = null; }
        document.getElementById('vodLimitTitle').textContent = `今日免费观影已达上限（每天最多 ${q.limit || vodDailyFreeLimit} 支影片）`;
        document.getElementById('vodLimitSub').textContent = '开通点播会员即可不限支数、不限时长畅看全网高清大片，还支持导入 TVBox 电视大屏！';
        document.getElementById('vodLimitOverlay')?.classList.remove('hidden');
      }
    }).catch(() => {});
  }

  if (isVodMemberActive()) {
    timerBadge.className = 'badge active';
    timerBadge.textContent = '👑 尊享会员 · 不限时';
  } else if (vodWebFreeOpen) {
    timerBadge.className = 'badge active';
    timerBadge.textContent = '🆓 网页免费畅看';
  } else {
    const watchedCnt = getDailyWatchedVodIds().length;
    const countTxt = vodDailyFreeLimit > 0 ? ` · 今日 ${watchedCnt}/${vodDailyFreeLimit} 支` : '';
    if (vodPreviewMinutes > 0) {
      timerBadge.className = 'badge expired';
      timerBadge.textContent = `⏱️ 试看前 ${vodPreviewMinutes} 分钟${countTxt}`;
    } else {
      timerBadge.className = 'badge active';
      timerBadge.textContent = `🆓 免费试看${countTxt}`;
    }
  }

  if (stage) {
    stage.classList.remove('hidden');
    stage.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  renderVodHotGrid();
  renderVodSelectorsAndPlay(true, new Set());
}

function renderVodSelectorsAndPlay(allowAutoRelay = true, triedRawKeys = new Set()) {
  if (!activeVodMovie) return;
  const sources = activeVodMovie.sortedSources || [];
  if (sources.length === 0) {
    const lineBox = document.getElementById('vodLinePills');
    if (lineBox) lineBox.innerHTML = '<span class="muted-sm">该影片暂无可用播放路线。</span>';
    return;
  }

  let curSrc = sources.find(s => s.siteKey === activeVodSiteKey);
  if (!curSrc) {
    curSrc = sources[0];
    activeVodSiteKey = curSrc.siteKey;
  }
  activeVodSourceIdx = sources.indexOf(curSrc);
  renderVodLinePillsOnly();

  const eps = curSrc.episodes || [];
  if (activeVodEpIdx >= eps.length) activeVodEpIdx = 0;

  const epWrap = document.getElementById('vodEpWrap');
  const epBox = document.getElementById('vodEpPills');
  if (eps.length > 1) {
    epWrap.classList.remove('hidden');
    epBox.innerHTML = eps.map((ep, i) =>
      `<button type="button" class="vod-ep-btn ${i === activeVodEpIdx ? 'active' : ''}" onclick="selectVodEpisode(${i})">${escapeHtml(ep.name)}</button>`
    ).join('');
  } else {
    epWrap.classList.add('hidden');
  }

  const prevBtn = document.getElementById('vodPrevEpBtn');
  const nextBtn = document.getElementById('vodNextEpBtn');
  if (prevBtn) prevBtn.disabled = activeVodEpIdx <= 0;
  if (nextBtn) nextBtn.disabled = activeVodEpIdx >= eps.length - 1;
  if (eps[activeVodEpIdx]) {
    playVodStreamUrl(eps[activeVodEpIdx].url, curSrc, allowAutoRelay, triedRawKeys);
  }
}

function selectVodSourceByKey(siteKey, isManualClick = false) {
  resortActiveMovieSourcesForWeb();
  activeVodSiteKey = siteKey;
  const curSrc = activeVodMovie?.sortedSources?.find(s => s.siteKey === siteKey);
  const m = curSrc ? getSiteMetric(curSrc.rawKey) : null;
  const allowRelay = !(isManualClick && m && m.webState === 'cors');
  renderVodSelectorsAndPlay(allowRelay, new Set());
}

function selectVodSource(idx) {
  const s = activeVodMovie?.sortedSources?.[idx];
  if (s) selectVodSourceByKey(s.siteKey, true);
}

function selectVodEpisode(idx) {
  activeVodEpIdx = idx;
  renderVodSelectorsAndPlay(true, new Set());
}

function playVodStreamUrl(streamUrl, srcObj, allowAutoRelay = true, triedRawKeys = new Set()) {
  activeVodStreamUrl = streamUrl || '';
  const video = document.getElementById('vodVideoPlayer');
  const overlay = document.getElementById('vodLimitOverlay');
  const tvOnlyOverlay = document.getElementById('vodTvOnlyOverlay');
  if (!video || !srcObj) return;
  overlay?.classList.add('hidden');
  tvOnlyOverlay?.classList.add('hidden');

  const siteKey = srcObj.siteKey;
  const rawKey = srcObj.rawKey || stripSiteKeyMaskClient(siteKey);
  triedRawKeys.add(rawKey);

  if (vodLoadTimer) { clearTimeout(vodLoadTimer); vodLoadTimer = null; }
  if (activeVodHls) { activeVodHls.destroy(); activeVodHls = null; }
  video.pause();
  video.onerror = null;
  video.onloadedmetadata = null;
  video.removeAttribute('src');

  (activeVodMovie?.sortedSources || []).forEach(s => { s._liveState = ''; });
  srcObj._liveState = 'testing';
  renderVodLinePillsOnly();

  const startTs = performance.now();
  let connected = false;
  let handledFailure = false;
  let lastSeekTs = 0;
  let seekPending = false;

  const handleFailureAndRelay = async (isTimeout) => {
    if (connected || handledFailure) return;
    handledFailure = true;
    if (vodLoadTimer) { clearTimeout(vodLoadTimer); vodLoadTimer = null; }
    if (activeVodHls) { activeVodHls.destroy(); activeVodHls = null; }
    srcObj._liveState = '';

    let finalState = 'timeout';
    let probeMs = 9999;
    if (!isTimeout) {
      const tProbe = performance.now();
      try {
        await fetch(streamUrl, { mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(3000) });
        finalState = 'cors';
        probeMs = Math.max(15, Math.round(performance.now() - tProbe));
      } catch (e) {
        finalState = 'timeout';
        probeMs = 9999;
      }
    }

    setSiteMetric(rawKey, {
      webState: finalState,
      speedMBs: 0,
      probeMs
    });
    persistPersonalVodState();
    autoSyncUserOrderQuietly();
    renderSiteList();
    resortActiveMovieSourcesForWeb();
    renderVodLinePillsOnly();

    if (allowAutoRelay && triedRawKeys.size < 6 && activeVodMovie) {
      const nextCandidate = activeVodMovie.sortedSources.find(s => {
        if (triedRawKeys.has(s.rawKey)) return false;
        const sm = getSiteMetric(s.rawKey);
        return sm.webState !== 'cors' && sm.webState !== 'timeout';
      });
      if (nextCandidate) {
        const failedBase = cleanBaseSiteName(srcObj.siteName);
        const nextBase = cleanBaseSiteName(nextCandidate.siteName);
        showToast(
          finalState === 'cors'
            ? `${failedBase} 浏览器受限(电视端可用)，已自动切至 ${nextBase}…`
            : `${failedBase} 连接超时，已自动切至 ${nextBase}…`,
          2400
        );
        activeVodSiteKey = nextCandidate.siteKey;
        renderVodSelectorsAndPlay(true, triedRawKeys);
        return;
      }
    }

    if (finalState === 'cors' && tvOnlyOverlay) {
      const titleEl = document.getElementById('vodTvOnlyTitle');
      if (titleEl) {
        titleEl.textContent = `${cleanBaseSiteName(srcObj.siteName)} 受浏览器跨域限制，TVBox 电视端畅看`;
      }
      tvOnlyOverlay.classList.remove('hidden');
    } else {
      showToast(`${cleanBaseSiteName(srcObj.siteName)} 连接超时，请切换其他路线或在 TVBox 电视端播放`, 3200);
    }
  };

  const markConnected = (fallbackLatencyMs) => {
    if (!connected) {
      connected = true;
      if (vodLoadTimer) { clearTimeout(vodLoadTimer); vodLoadTimer = null; }
      srcObj._liveState = '';
      reportSiteVerifiedPlayable(rawKey);
      const prev = getSiteMetric(rawKey);
      if (prev.webState !== 'ok') {
        setSiteMetric(rawKey, {
          webState: 'ok',
          latencyMs: Math.round(fallbackLatencyMs)
        });
        persistPersonalVodState();
        autoSyncUserOrderQuietly();
        renderSiteList();
      }
      renderVodLinePillsOnly();
    }
  };

  vodLoadTimer = setTimeout(() => {
    if (!connected) {
      handleFailureAndRelay(true);
    }
  }, 7500);

  const getCurLimitSec = () => (!isWebVodUnlimited() && vodPreviewMinutes > 0) ? vodPreviewMinutes * 60 : 0;
  const timerBadge = document.getElementById('vodPreviewTimerBadge');


  // 断点续播 + 自动跳过片头
  const curMovieKey = activeVodMovie?.id || activeVodMovie?.title || '';
  const savedProg = getVodWatchProgress(curMovieKey);
  syncVodSkipButtonsUI();
  let resumedOnce = false;
  let outroSkippedThisEp = false;
  const tryResumeTime = () => {
    if (resumedOnce) return;
    resumedOnce = true;
    const skipOn = document.getElementById('vodSkipIoCb')?.checked ?? true;
    const skipCfg = getVodSkipConfig(curMovieKey);
    const introSec = (skipOn && skipCfg && Number(skipCfg.introSec) > 0) ? Number(skipCfg.introSec) : 0;
    const savedT = (savedProg && Number(savedProg.epIdx) === activeVodEpIdx && Number(savedProg.time) > 10) ? Number(savedProg.time) : 0;

    const curLimit = getCurLimitSec();
    if (savedT > 10 && savedT >= introSec) {
      const targetT = curLimit > 0 ? Math.min(savedT, curLimit - 5) : savedT;
      if (targetT > 10) {
        video.currentTime = targetT;
        showToast(`⏩ 已为您自动续播至 ${formatVodTime(targetT)}`, 2200);
      }
    } else if (introSec > 0 && Number.isFinite(video.duration) && introSec < video.duration - 10) {
      const targetT = curLimit > 0 ? Math.min(introSec, curLimit - 5) : introSec;
      if (targetT > 0) {
        video.currentTime = targetT;
        showToast(`⏭ 已自动跳过片头 (${formatVodTime(targetT)})`, 2200);
      }
    }
  };
  video.addEventListener('loadedmetadata', tryResumeTime, { once: true });

  video.onended = () => {
    const autoNext = document.getElementById('vodAutoNextCb')?.checked ?? true;
    if (autoNext) {
      const eps = activeVodMovie?.sortedSources?.[activeVodSourceIdx]?.episodes || [];
      if (activeVodEpIdx < eps.length - 1) {
        showToast('⏭ 本集播放完毕，正在自动播放下一集...', 2200);
        stepVodEpisode(1);
      }
    }
  };

  let lastProgSaveTs = 0;
  if (activeVodMovie) {
    const curEps = activeVodMovie.sortedSources?.[activeVodSourceIdx]?.episodes || [];
    const curEpName = curEps[activeVodEpIdx]?.name || `第${activeVodEpIdx + 1}集`;
    saveVodHistoryEntry(activeVodMovie, activeVodEpIdx, curEpName, savedProg && Number(savedProg.epIdx) === activeVodEpIdx ? Number(savedProg.time || 0) : 0);
  }
  video.ontimeupdate = () => {
    const nowTs = Date.now();
    if (curMovieKey && video.currentTime > 5 && (nowTs - lastProgSaveTs > 5000)) {
      lastProgSaveTs = nowTs;
      saveVodWatchProgress(curMovieKey, activeVodEpIdx, video.currentTime);
      const curEps = activeVodMovie?.sortedSources?.[activeVodSourceIdx]?.episodes || [];
      const curEpName = curEps[activeVodEpIdx]?.name || `第${activeVodEpIdx + 1}集`;
      if (activeVodMovie) saveVodHistoryEntry(activeVodMovie, activeVodEpIdx, curEpName, video.currentTime);
    }
    // 自动跳过片尾 -> 自动连播下一集
    if (!outroSkippedThisEp && curMovieKey && Number.isFinite(video.duration) && video.duration > 30) {
      const skipOn = document.getElementById('vodSkipIoCb')?.checked ?? true;
      const autoNext = document.getElementById('vodAutoNextCb')?.checked ?? true;
      if (skipOn && autoNext) {
        const skipCfg = getVodSkipConfig(curMovieKey);
        const outroSec = Number(skipCfg?.outroSec || 0);
        const introSec = Number(skipCfg?.introSec || 0);
        const remain = video.duration - video.currentTime;
        if (outroSec > 5 && video.duration > (introSec + outroSec + 30) && remain <= outroSec && video.currentTime > Math.max(15, introSec + 8)) {
          const eps = activeVodMovie?.sortedSources?.[activeVodSourceIdx]?.episodes || [];
          if (activeVodEpIdx < eps.length - 1) {
            outroSkippedThisEp = true;
            showToast(`⏭ 已自动跳过片尾，正在播放下一集...`, 2400);
            stepVodEpisode(1);
            return;
          }
        }
      }
    }
    const limitSec = getCurLimitSec();
    if (limitSec <= 0) {
      if (timerBadge && isVodMemberActive() && !timerBadge.textContent.includes('尊享会员')) {
        timerBadge.className = 'badge active';
        timerBadge.textContent = '👑 尊享会员 · 不限时';
      }
      document.getElementById('vodConvertBar')?.classList.add('hidden');
      return;
    }
    const rem = Math.max(0, Math.ceil(limitSec - video.currentTime));
    const mm = String(Math.floor(rem / 60)).padStart(2, '0');
    const ss = String(rem % 60).padStart(2, '0');
    if (timerBadge) timerBadge.textContent = `⏱️ 试看剩余 ${mm}:${ss}`;
    const convBar = document.getElementById('vodConvertBar');
    const convTxt = document.getElementById('vodConvertText');
    if (convBar && !vodConvertDismissed && rem > 0 && rem <= 120) {
      convBar.classList.remove('hidden');
      if (convTxt) {
        convTxt.innerHTML = `⏱️ 试看仅剩 <b>${mm}:${ss}</b> · <b>¥9.9 尝鲜月卡</b> / <b>¥58.8 全年不限时</b>，不限时长畅看全网高清大片！`;
      }
    }
    if (video.currentTime >= limitSec) {
      video.pause();
      convBar?.classList.add('hidden');
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      document.getElementById('vodLimitTitle').textContent = `试看已达上限（前 ${vodPreviewMinutes} 分钟）`;
      overlay?.classList.remove('hidden');
    }
  };

  video.onseeking = () => {
    const limitSec = getCurLimitSec();
    if (limitSec > 0 && video.currentTime > limitSec) {
      video.currentTime = Math.max(0, limitSec - 1);
      showToast(`游客最多可试看前 ${vodPreviewMinutes} 分钟，开通会员不限时！`);
      return;
    }
    lastSeekTs = performance.now();
    seekPending = true;
    srcObj._liveState = 'seeking';
    renderVodLinePillsOnly();
  };

  const tryPlay = () => {
    const p = video.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        video.muted = true;
        video.play().then(() => showToast('已静音起播，点击音量键开启声音', 2500)).catch(() => {});
      });
    }
  };

  const canNativeHls = Boolean(video.canPlayType && video.canPlayType('application/vnd.apple.mpegurl'));
  if (typeof Hls !== 'undefined' && Hls.isSupported()) {
    const hls = new Hls({ maxBufferLength: 20, enableWorker: true });
    activeVodHls = hls;
    let manifestLatency = 0;

    hls.on(Hls.Events.MANIFEST_PARSED, () => {
      manifestLatency = Math.max(10, Math.round(performance.now() - startTs));
      tryPlay();
    });
    hls.on(Hls.Events.FRAG_LOADED, (_, data) => {
      const now = performance.now();
      const baseLat = manifestLatency || Math.max(10, Math.round(now - startTs));
      markConnected(baseLat);

      const frag = data?.frag || {};
      const st = frag.stats || data?.stats || {};
      const fallbackBytes = st.loaded || st.total || 0;
      const fallbackMs = Math.max(15, (st.loading?.end || now) - (st.loading?.start || startTs));

      const check = inspectRealNetworkTransfer(frag.url, fallbackBytes, fallbackMs);
      if (!check.valid) {
        if (srcObj._liveState === 'seeking') {
          srcObj._liveState = '';
          renderVodLinePillsOnly();
        }
        return;
      }
      const isSeekBurst = seekPending && (now - lastSeekTs <= 10000);
      const sampleLatency = isSeekBurst ? Math.max(15, Math.round(now - lastSeekTs)) : baseLat;
      const weight = isSeekBurst ? 2.0 : 1.0;
      if (isSeekBurst) seekPending = false;
      srcObj._liveState = '';
      recordVodNetworkSample(rawKey, check.speedMBs, sampleLatency, weight, isSeekBurst);
    });
    hls.on(Hls.Events.ERROR, (_, errData) => {
      if (errData.fatal) {
        const isTimeout = errData.details === Hls.ErrorDetails.MANIFEST_LOAD_TIMEOUT || errData.details === Hls.ErrorDetails.FRAG_LOAD_TIMEOUT;
        handleFailureAndRelay(isTimeout);
      }
    });
    hls.loadSource(streamUrl);
    hls.attachMedia(video);
  } else if (canNativeHls) {
    video.src = streamUrl;
    video.onloadedmetadata = () => {
      markConnected(Math.max(10, Math.round(performance.now() - startTs)));
      tryPlay();
    };
    video.onerror = () => handleFailureAndRelay(false);
    tryPlay();
  } else {
    video.src = streamUrl;
    video.onloadedmetadata = () => {
      markConnected(Math.max(10, Math.round(performance.now() - startTs)));
      tryPlay();
    };
    video.onerror = () => handleFailureAndRelay(false);
    tryPlay();
  }
}

function closeVodModal() {
  if (vodLoadTimer) { clearTimeout(vodLoadTimer); vodLoadTimer = null; }
  const video = document.getElementById('vodVideoPlayer');
  if (activeVodHls) { activeVodHls.destroy(); activeVodHls = null; }
  if (video) {
    video.pause();
    video.ontimeupdate = null;
    video.onseeking = null;
    video.onerror = null;
    video.onloadedmetadata = null;
    video.removeAttribute('src');
    video.load();
  }
  exitVodAnyFullscreen();
  resetCustomVodPlayerUI();
  activeVodMovieIdx = -1;
  document.getElementById('vodInlineStage')?.classList.add('hidden');
  document.getElementById('vodTvOnlyOverlay')?.classList.add('hidden');
  renderVodHotGrid();
}

// 智能计算海报网格列数：根据实际影片数量自动匹配最饱满的行/列组合
function applySmartVodGridLayout(gridEl, count) {
  if (!gridEl || !count) return;
  const n = Number(count);

  // 电脑端列数（优先 5 / 4 / 3 列整除，否则选最后一行空位最少的列数）
  let desktopCols = 5;
  if (n <= 5) {
    desktopCols = Math.max(2, n);
  } else if (n % 5 === 0) {
    desktopCols = 5;
  } else if (n % 4 === 0) {
    desktopCols = 4;
  } else if (n % 3 === 0) {
    desktopCols = 3;
  } else {
    let bestCols = 5;
    let minEmpty = 99;
    for (const c of [5, 4, 3]) {
      const rem = n % c;
      const empty = rem === 0 ? 0 : c - rem;
      if (empty < minEmpty) {
        minEmpty = empty;
        bestCols = c;
      }
    }
    desktopCols = bestCols;
  }

  // 手机端列数（偶数默认 2 列完全填满；3 的倍数且为奇数如 3/9/15 用 3 列完全填满）
  let mobileCols = 2;
  if (n === 1) mobileCols = 1;
  else if (n % 2 === 0) mobileCols = 2;
  else if (n % 3 === 0) mobileCols = 3;
  else mobileCols = 2;

  gridEl.style.setProperty('--vod-cols-desktop', String(desktopCols));
  gridEl.style.setProperty('--vod-cols-mobile', String(mobileCols));
}

// 手机切后台或息屏时自动暂停播放，防止后台偷跑流量或持续出声
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    const liveV = document.getElementById('liveVideoPlayer');
    if (liveV && !liveV.paused) liveV.pause();
    const vodV = document.getElementById('vodVideoPlayer');
    if (vodV && !vodV.paused) vodV.pause();
    const tutV = document.querySelector('#tutorialVideoWrap video');
    if (tutV && !tutV.paused) tutV.pause();
  }
});

// ================= 安装大全：品牌搜索与设备分类筛选 =================
function filterBrandGuides() {
  const q = (document.getElementById('brandGuideSearch')?.value || '').trim().toLowerCase();
  const activeCatBtn = document.querySelector('#brandCatTabs .seg-btn.active');
  const cat = activeCatBtn ? activeCatBtn.dataset.bcat : 'all';
  const items = document.querySelectorAll('#brandGuideList .brand-item');
  items.forEach(el => {
    const itemCat = el.dataset.bcat || '';
    const kw = ((el.dataset.keywords || '') + ' ' + (el.querySelector('summary')?.textContent || '')).toLowerCase();
    const catOk = (cat === 'all' || itemCat === cat);
    const qOk = (!q || kw.includes(q));
    el.classList.toggle('hidden', !(catOk && qOk));
    if (q && catOk && qOk) el.open = true;
  });
}


// ================= 专属邀请裂变海报生成（纯前端 Canvas 高清合成，支持微信长按保存/转发） =================
let activeInvitePosterMeta = null;
let activePosterTheme = 'cinema';
let activePosterDataUrl = '';

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function generateLocalQrCanvas(text, size = 240) {
  return new Promise((resolve) => {
    if (typeof QRCode !== 'undefined') {
      try {
        const tmp = document.createElement('div');
        tmp.style.cssText = 'position:fixed;left:-9999px;top:-9999px;visibility:hidden;';
        document.body.appendChild(tmp);
        new QRCode(tmp, {
          text,
          width: size,
          height: size,
          colorDark: '#0f172a',
          colorLight: '#ffffff',
          correctLevel: QRCode.CorrectLevel.M
        });
        setTimeout(() => {
          const qrCanvas = tmp.querySelector('canvas');
          const qrImg = tmp.querySelector('img');
          if (qrCanvas) {
            const copyC = document.createElement('canvas');
            copyC.width = qrCanvas.width;
            copyC.height = qrCanvas.height;
            copyC.getContext('2d').drawImage(qrCanvas, 0, 0);
            tmp.remove();
            resolve(copyC);
            return;
          }
          if (qrImg && qrImg.src) {
            const img = new Image();
            img.onload = () => { tmp.remove(); resolve(img); };
            img.onerror = () => { tmp.remove(); resolve(null); };
            img.src = qrImg.src;
            return;
          }
          tmp.remove();
          resolve(null);
        }, 60);
        return;
      } catch (e) {}
    }
    // 兜底远程二维码（带 anonymous CORS，避免污染 Canvas）
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&data=${encodeURIComponent(text)}`;
  });
}

async function renderInvitePosterImage(themeKey = 'cinema') {
  if (!activeInvitePosterMeta) return;
  activePosterTheme = themeKey;

  const loadingEl = document.getElementById('invitePosterLoading');
  const imgEl = document.getElementById('invitePosterImg');
  if (loadingEl) { loadingEl.textContent = '正在合成高清专属海报...'; loadingEl.classList.remove('hidden'); }
  if (imgEl) imgEl.classList.add('hidden');

  const { invUrl, invCode, rewardDays } = activeInvitePosterMeta;
  const trialDays = Number(currentTrialDays || 7);
  const liveCnt = Number(currentLiveCount || 49);
  const vodCnt = Number(currentVodCount || 21);

  const palettes = {
    cinema: {
      bgTop: '#070d1f',
      bgMid: '#0f1f44',
      bgBot: '#091124',
      glow1: 'rgba(59, 130, 246, 0.36)',
      glow2: 'rgba(16, 185, 129, 0.24)',
      accentText: '#38bdf8',
      ribbonStart: '#2563eb',
      ribbonEnd: '#06b6d4',
      cardBg: 'rgba(15, 23, 42, 0.72)',
      cardBorder: 'rgba(96, 165, 250, 0.28)',
      qrAccent: '#2563eb'
    },
    gold: {
      bgTop: '#24090d',
      bgMid: '#451218',
      bgBot: '#1b070a',
      glow1: 'rgba(245, 158, 11, 0.34)',
      glow2: 'rgba(239, 68, 68, 0.26)',
      accentText: '#fcd34d',
      ribbonStart: '#d97706',
      ribbonEnd: '#f59e0b',
      cardBg: 'rgba(44, 14, 18, 0.76)',
      cardBorder: 'rgba(251, 191, 36, 0.34)',
      qrAccent: '#b45309'
    }
  };
  const pal = palettes[themeKey] || palettes.cinema;

  const W = 750;
  const H = 1180;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const fontStack = '"PingFang SC", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, sans-serif';

  // 1. 背景深色渐变
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, pal.bgTop);
  bgGrad.addColorStop(0.5, pal.bgMid);
  bgGrad.addColorStop(1, pal.bgBot);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // 2. 氛围光晕装饰
  const g1 = ctx.createRadialGradient(140, 140, 20, 140, 140, 380);
  g1.addColorStop(0, pal.glow1);
  g1.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, W, H);

  const g2 = ctx.createRadialGradient(640, 680, 20, 640, 680, 360);
  g2.addColorStop(0, pal.glow2);
  g2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, W, H);

  // 3. 顶部品牌徽章
  drawRoundedRectPath(ctx, 185, 58, 380, 50, 25);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f8fafc';
  ctx.font = `700 23px ${fontStack}`;
  ctx.fillText('📺  TVBox 电视影视 · 898598.xyz', W / 2, 83);

  // 4. 主标题（高转化大字）
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 58px ${fontStack}`;
  ctx.fillText('告别电视套娃收费', W / 2, 182);

  ctx.fillStyle = pal.accentText;
  ctx.font = `800 40px ${fontStack}`;
  ctx.fillText('一链畅看全网高清大片 & 央卫视', W / 2, 248);

  // 5. 福利横幅（免费试用 + 双方各送会员天数）
  drawRoundedRectPath(ctx, 56, 304, W - 112, 118, 22);
  const ribGrad = ctx.createLinearGradient(56, 304, W - 56, 422);
  ribGrad.addColorStop(0, pal.ribbonStart);
  ribGrad.addColorStop(1, pal.ribbonEnd);
  ctx.fillStyle = ribGrad;
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = `900 34px ${fontStack}`;
  ctx.fillText(`🎁 扫码注册赠送 ${trialDays} 天点播直播会员`, W / 2, 345);
  ctx.font = `700 23px ${fontStack}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  const subBonus = inviteRewardPercent > 0
    ? `好友邀请下单 · 双方每单各返 ${inviteRewardPercent}% 会员时长（长期有效）`
    : '注册即领专属超短地址 · 电视/盒子/手机全通用';
  ctx.fillText(subBonus, W / 2, 390);

  // 6. 三大核心卖点卡片
  const perks = [
    { icon: '🎬', title: `${vodCnt} 条高速高清点播路线`, sub: '全网电影/热剧/动漫/短剧随心搜 · 手机网页直接播' },
    { icon: '📡', title: `${liveCnt} 台高清央卫视直播`, sub: '毫秒切台 · 多源自动测速维护 · 告别失效卡顿' },
    { icon: '⚡', title: '超短地址 3 分钟装好', sub: '支持小米/华为/海信/TCL/创维电视、盒子与手机' }
  ];

  let curY = 454;
  for (const pk of perks) {
    drawRoundedRectPath(ctx, 56, curY, W - 112, 102, 18);
    ctx.fillStyle = pal.cardBg;
    ctx.fill();
    ctx.strokeStyle = pal.cardBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = `40px ${fontStack}`;
    ctx.fillText(pk.icon, 112, curY + 52);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#f8fafc';
    ctx.font = `800 27px ${fontStack}`;
    ctx.fillText(pk.title, 158, curY + 38);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = `500 21px ${fontStack}`;
    ctx.fillText(pk.sub, 158, curY + 72);

    curY += 118;
  }

  // 7. 底部白色二维码卡片（确保微信/相机 100% 秒识别）
  const cardTop = 830;
  const cardH = 294;
  drawRoundedRectPath(ctx, 56, cardTop, W - 112, cardH, 26);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  // 绘制二维码
  const qrSource = await generateLocalQrCanvas(invUrl, 230);
  const qrBoxX = 88;
  const qrBoxY = cardTop + 32;
  const qrSize = 230;

  if (qrSource) {
    ctx.drawImage(qrSource, qrBoxX, qrBoxY, qrSize, qrSize);
  } else {
    drawRoundedRectPath(ctx, qrBoxX, qrBoxY, qrSize, qrSize, 12);
    ctx.fillStyle = '#f1f5f9';
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#64748b';
    ctx.font = `700 20px ${fontStack}`;
    ctx.fillText('二维码生成失败', qrBoxX + qrSize / 2, qrBoxY + qrSize / 2);
  }

  // 右侧引导文案
  const rx = 346;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#0f172a';
  ctx.font = `900 32px ${fontStack}`;
  ctx.fillText('浏览器 / 相机扫码', rx, cardTop + 72);

  ctx.fillStyle = pal.qrAccent;
  ctx.font = `800 25px ${fontStack}`;
  ctx.fillText(`注册即送 ${trialDays} 天点播直播会员`, rx, cardTop + 116);

  // 邀请码胶囊
  drawRoundedRectPath(ctx, rx, cardTop + 144, 314, 46, 12);
  ctx.fillStyle = '#f1f5f9';
  ctx.fill();
  ctx.fillStyle = '#334155';
  ctx.font = `700 22px ${fontStack}`;
  ctx.fillText(`专属邀请码：${invCode}`, rx + 16, cardTop + 167);

  // 微信打开小提示（防拦截）
  ctx.fillStyle = '#64748b';
  ctx.font = `500 19px ${fontStack}`;
  ctx.fillText('微信内请勿直接扫码打开', rx, cardTop + 224);
  ctx.fillText('浏览器输 898598.xyz 注册填码', rx, cardTop + 252);

  // 底部小字网址
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(226, 232, 240, 0.58)';
  ctx.font = `600 19px ${fontStack}`;
  ctx.fillText('永久官网：898598.xyz · 云端自动维护', W / 2, H - 26);

  try {
    activePosterDataUrl = canvas.toDataURL('image/png');
    if (imgEl) {
      imgEl.src = activePosterDataUrl;
      imgEl.classList.remove('hidden');
    }
    if (loadingEl) loadingEl.classList.add('hidden');
  } catch (e) {
    if (loadingEl) loadingEl.textContent = '海报合成受浏览器限制，请点击下方「复制推广文案」分享';
  }
}

function openInvitePosterModal(meta) {
  activeInvitePosterMeta = meta;
  const modal = document.getElementById('invitePosterModal');
  if (!modal) return;
  modal.classList.remove('hidden');

  // 绑定风格切换按钮
  document.querySelectorAll('#posterThemeTabs .poster-theme-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.ptheme === activePosterTheme);
    btn.onclick = () => {
      document.querySelectorAll('#posterThemeTabs .poster-theme-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      renderInvitePosterImage(btn.dataset.ptheme);
    };
  });

  // 绑定下载图片按钮
  const dlBtn = document.getElementById('downloadPosterBtn');
  if (dlBtn) {
    dlBtn.onclick = () => {
      if (!activePosterDataUrl) { showToast('海报尚未生成完成'); return; }
      const a = document.createElement('a');
      a.href = activePosterDataUrl;
      a.download = `TVBox邀请海报_${meta.invCode}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      showToast('✅ 海报已开始下载（手机端也可直接长按图片保存）', 2800);
    };
  }

  // 绑定一键复制推广文案按钮
  const copyTxtBtn = document.getElementById('copyPosterTextBtn');
  if (copyTxtBtn) {
    copyTxtBtn.onclick = () => {
      const trialDays = Number(currentTrialDays || 10);
      const rewardTxt = inviteRewardPercent > 0 ? `，订阅套餐双方各返 ${inviteRewardPercent}% 时长！` : '！';
      const invPlain = String(meta.invUrl || '').replace(/^https?:\/\//i, '');
      const text = `📺 高清大片 + ${currentLiveCount}台央卫视直播，注册赠送${trialDays}天点播直播会员${rewardTxt}\n👉 ${invPlain}\n（复制上方网址到手机浏览器打开）`;
      copyText(text, copyTxtBtn);
    };
  }

  renderInvitePosterImage(activePosterTheme);
}

function updatePaymentQrDisplay() {
  const qrImg = document.getElementById('qrImage');
  if (qrImg) qrImg.src = selectedPayMethod === 'wechat' ? wechatQrUrl : alipayQrUrl;
  const aliBtn = document.getElementById('alipayDirectBtn');
  const tipEl = document.getElementById('mobilePayTip');
  if (aliBtn) {
    const showAli = selectedPayMethod === 'alipay' && Boolean(alipayPayLink);
    aliBtn.classList.toggle('hidden', !showAli);
    if (showAli) aliBtn.href = alipayPayLink;
  }
  if (tipEl) {
    tipEl.textContent = selectedPayMethod === 'alipay' && alipayPayLink
      ? '手机端点击上方蓝色按钮可直接拉起支付宝付款，无需截图！'
      : '同手机支付：点击保存收款码，打开微信/支付宝「扫一扫 → 相册」即可';
  }
}

function saveCurrentQrToAlbum() {
  const url = selectedPayMethod === 'wechat' ? wechatQrUrl : alipayQrUrl;
  const a = document.createElement('a');
  a.href = url;
  a.download = selectedPayMethod === 'wechat' ? 'wechat_pay_qr.png' : 'alipay_pay_qr.png';
  a.target = '_blank';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  showToast('💾 已触发保存收款码（如浏览器直接打开图片，长按即可保存）', 3000);
}

function copyElderGuide(subUrl) {
  const text = `📺 电视配置5步：\n1. 打开 TVBox → 设置 → 配置地址\n2. 手机扫电视二维码（浏览器打开）\n3. 手机→点击右下角【配置】\n4. 第一行（纯直播选第二行）粘贴下方地址并推送：\n${subUrl}\n5. 电视点【确定】→【返回】后即可观看`;
  copyText(text);
}

async function submitUserSurvey() {
  const token = localStorage.getItem('tvbox_token');
  if (!token) { openAuthModal(false); return; }
  const source = document.getElementById('surveySource')?.value || '';
  const device = document.getElementById('surveyDevice')?.value || '';
  const suggestion = (document.getElementById('surveySuggestion')?.value || '').trim();
  if (!source || !device) { showToast('请先选择获知渠道与观看设备'); return; }
  const btn = document.getElementById('submitSurveyBtn');
  if (btn) { btn.disabled = true; btn.textContent = '提交中...'; }
  try {
    const res = await fetch(API_BASE + '/api/survey/submit', {
      method: 'POST',
      headers: deviceHeaders({ 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token }),
      body: JSON.stringify({ source, device, suggestion })
    });
    const data = await res.json();
    if (!res.ok) { showToast(data.error || '提交失败', 3000); return; }
    showToast(data.message || '提交成功！', 3500);
    document.getElementById('surveyCard')?.classList.add('hidden');
    checkLoginState();
  } catch (e) { showToast('网络异常'); }
  finally { if (btn) { btn.disabled = false; btn.textContent = '🎁 提交问卷并领取会员天数'; } }
}

async function startMyGroupBuy() {
  const token = localStorage.getItem('tvbox_token');
  if (!token) { openAuthModal(false); return; }
  const planCode = document.getElementById('gbPlanSelect')?.value || '';
  try {
    const res = await fetch(API_BASE + '/api/groupbuy/create', {
      method: 'POST',
      headers: deviceHeaders({ 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token }),
      body: JSON.stringify({ planCode, forceNew: true })
    });
    const data = await res.json();
    if (!res.ok) { showToast(data.error || '发起失败', 2800); return; }
    renderMyGroupBuyBox(data.groupbuy);
    showToast(`🎉 已发起「${data.groupbuy.planName}」拼团！快分享给好友吧`, 2800);
  } catch (e) { showToast('网络异常'); }
}

function renderMyGroupBuyBox(gb) {
  if (!gb) return;
  const box = document.getElementById('groupBuyActiveBox');
  const urlEl = document.getElementById('myGroupBuyUrl');
  const progEl = document.getElementById('groupBuyProgressTxt');
  const copyBtn = document.getElementById('copyGroupBuyUrlBtn');
  const startBtn = document.getElementById('startGroupBuyBtn');
  const selEl = document.getElementById('gbPlanSelect');
  if (selEl && gb.planCode) selEl.value = gb.planCode;
  if (box) box.classList.remove('hidden');
  if (startBtn) startBtn.textContent = gb.completed ? '🔥 重开新拼团' : '🔄 更换套餐重开';
  const shareUrl = `${location.origin}${location.pathname}?gb=${encodeURIComponent(gb.id)}&ref=${encodeURIComponent(currentUser?.invite_code || '')}`;
  if (urlEl) urlEl.textContent = shareUrl;
  if (progEl) {
    const cnt = (gb.members || []).length;
    const pName = gb.planName || '会员套餐';
    progEl.textContent = gb.completed ? `🎉 「${pName}」已成团！同款时长已发放到账` : `「${pName}」进度：${cnt}/${gb.targetMembers} 位好友已参团`;
  }
  if (copyBtn) {
    const rType = gb.rewardType || groupbuyRewardType;
    const zhe = (Number(gb.discountPercent ?? groupbuyDiscountPercent) / 10).toFixed(1).replace(/\.0$/, '');
    const perkTxt = rType === 'discount' ? `立享 ${zhe} 折` : `立赠 ${gb.bonusPercent ?? groupbuyBonusPercent}% 同套餐时长`;
    copyBtn.onclick = () => copyText(`🔥 我发起了 TVBox「${gb.planName || '会员'}」${groupbuySize}人拼团，参团${perkTxt}！\n👉 ${shareUrl.replace(/^https?:\/\//i, '')}\n（复制上方网址到手机浏览器打开）`, copyBtn);
  }
}

// ================= V11: 点播上下集、快进快退、画中画、断点续播 =================
function stepVodEpisode(delta) {
  if (!activeVodMovie) return;
  const curSrc = activeVodMovie.sortedSources?.find(s => s.siteKey === activeVodSiteKey) || activeVodMovie.sortedSources?.[0];
  const eps = curSrc?.episodes || [];
  const nextIdx = activeVodEpIdx + delta;
  if (nextIdx < 0) { showToast('已经是第一集了'); return; }
  if (nextIdx >= eps.length) { showToast('已经是最后一集了'); return; }
  activeVodEpIdx = nextIdx;
  saveVodWatchProgress(activeVodMovie.id || activeVodMovie.title, activeVodEpIdx, 0);
  renderVodSelectorsAndPlay(true, new Set());
}

function seekVodRelative(deltaSec) {
  const v = document.getElementById('vodVideoPlayer');
  if (!v || !Number.isFinite(v.duration)) return;
  const next = Math.max(0, Math.min(v.duration, v.currentTime + deltaSec));
  v.currentTime = next;
  showToast(deltaSec > 0 ? `⏩ 快进 ${deltaSec} 秒` : `⏪ 快退 ${Math.abs(deltaSec)} 秒`, 1200);
}

async function toggleVodPip() {
  const v = document.getElementById('vodVideoPlayer');
  if (!v) return;
  try {
    if (document.pictureInPictureElement) {
      await document.exitPictureInPicture();
    } else if (v.requestPictureInPicture) {
      await v.requestPictureInPicture();
    } else {
      showToast('当前浏览器暂不支持画中画小窗', 2200);
    }
  } catch (e) {
    showToast('请先开始播放视频后再开启画中画', 2200);
  }
}

const VOD_PROGRESS_KEY = 'tvbox_vod_progress_v1';
function getVodWatchProgress(movieKey) {
  if (!movieKey) return null;
  try {
    const map = JSON.parse(localStorage.getItem(VOD_PROGRESS_KEY) || '{}');
    return map[movieKey] || null;
  } catch (e) { return null; }
}
function saveVodWatchProgress(movieKey, epIdx, sec) {
  if (!movieKey) return;
  try {
    const map = JSON.parse(localStorage.getItem(VOD_PROGRESS_KEY) || '{}');
    map[movieKey] = { epIdx: Number(epIdx || 0), time: Math.floor(Number(sec || 0)), ts: Date.now() };
    const entries = Object.entries(map).sort((a, b) => (b[1]?.ts || 0) - (a[1]?.ts || 0)).slice(0, 60);
    localStorage.setItem(VOD_PROGRESS_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch (e) {}
}

// ================= V15: 全自定义点播播放器（全屏下完整保留上一集/下一集/自动连播/进度条/全屏） =================
let vodCtrlHideTimer = null;
let vodIsDraggingProg = false;
let vodCustomPlayerInited = false;

function formatVodTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function showVodControlsTemporarily(autoHide = true) {
  const wrap = document.getElementById('vodPlayerContainer');
  const v = document.getElementById('vodVideoPlayer');
  if (!wrap) return;
  wrap.classList.remove('vod-controls-hidden');
  clearTimeout(vodCtrlHideTimer);
  if (autoHide && v && !v.paused && !vodIsDraggingProg) {
    vodCtrlHideTimer = setTimeout(() => {
      if (v && !v.paused && !vodIsDraggingProg) {
        wrap.classList.add('vod-controls-hidden');
      }
    }, 3500);
  }
}

function syncCustomVodPlayState() {
  const wrap = document.getElementById('vodPlayerContainer');
  const v = document.getElementById('vodVideoPlayer');
  const playBtn = document.getElementById('vodPlayPauseBtn');
  if (!wrap || !v) return;
  const playing = !v.paused && !v.ended;
  wrap.classList.toggle('is-playing', playing);
  if (playBtn) playBtn.textContent = playing ? '⏸' : '▶';
  if (playing) showVodControlsTemporarily(true);
  else {
    clearTimeout(vodCtrlHideTimer);
    wrap.classList.remove('vod-controls-hidden');
  }
}

function syncCustomVodVolumeUI() {
  const v = document.getElementById('vodVideoPlayer');
  const muteBtn = document.getElementById('vodMuteBtn');
  const volSlider = document.getElementById('vodVolSlider');
  if (!v) return;
  const muted = v.muted || v.volume === 0;
  if (muteBtn) muteBtn.textContent = muted ? '🔇' : '🔊';
  if (volSlider) volSlider.value = muted ? '0' : String(v.volume);
}

function syncCustomVodProgressUI() {
  if (vodIsDraggingProg) return;
  const v = document.getElementById('vodVideoPlayer');
  const slider = document.getElementById('vodProgressSlider');
  const timeEl = document.getElementById('vodTimeText');
  if (!v) return;
  const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 0;
  const cur = Number.isFinite(v.currentTime) ? v.currentTime : 0;
  if (timeEl) timeEl.textContent = `${formatVodTime(cur)} / ${formatVodTime(dur)}`;
  if (slider) {
    const pct = dur > 0 ? Math.min(100, Math.max(0, (cur / dur) * 100)) : 0;
    slider.value = String(Math.round(pct * 10));
    slider.style.setProperty('--prog-pct', pct.toFixed(2) + '%');
  }
}

function resetCustomVodPlayerUI() {
  clearTimeout(vodCtrlHideTimer);
  vodIsDraggingProg = false;
  const wrap = document.getElementById('vodPlayerContainer');
  if (wrap) {
    wrap.classList.remove('is-playing', 'vod-controls-hidden', 'vod-pseudo-fs');
  }
  const playBtn = document.getElementById('vodPlayPauseBtn');
  if (playBtn) playBtn.textContent = '▶';
  const timeEl = document.getElementById('vodTimeText');
  if (timeEl) timeEl.textContent = '00:00 / 00:00';
  const slider = document.getElementById('vodProgressSlider');
  if (slider) {
    slider.value = '0';
    slider.style.setProperty('--prog-pct', '0%');
  }
}

function toggleVodPlayPause() {
  const v = document.getElementById('vodVideoPlayer');
  if (!v) return;
  if (v.paused || v.ended) {
    v.play().catch(() => {});
  } else {
    v.pause();
  }
  showVodControlsTemporarily(true);
}

function isVodInFullscreen() {
  const wrap = document.getElementById('vodPlayerContainer');
  const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
  return Boolean((fsEl && wrap && (fsEl === wrap || wrap.contains(fsEl))) || wrap?.classList.contains('vod-pseudo-fs'));
}

function syncVodFullscreenBtnUI() {
  const fsBtn = document.getElementById('vodFsBtn');
  const inFs = isVodInFullscreen();
  if (fsBtn) {
    fsBtn.textContent = inFs ? '⤢' : '⛶';
    fsBtn.title = inFs ? '退出全屏' : '全屏';
  }
}

function exitVodAnyFullscreen() {
  const wrap = document.getElementById('vodPlayerContainer');
  const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
  if (fsEl) {
    (document.exitFullscreen || document.webkitExitFullscreen)?.call(document)?.catch?.(() => {});
  }
  if (wrap) wrap.classList.remove('vod-pseudo-fs');
  try { screen.orientation?.unlock?.(); } catch (e) {}
  syncVodFullscreenBtnUI();
}

function toggleVodContainerFullscreen() {
  const wrap = document.getElementById('vodPlayerContainer');
  if (!wrap) return;
  if (isVodInFullscreen()) {
    exitVodAnyFullscreen();
    return;
  }
  const onEnter = () => {
    syncVodFullscreenBtnUI();
    showVodControlsTemporarily(true);
    try {
      if (window.innerWidth < 900 && screen.orientation && screen.orientation.lock) {
        screen.orientation.lock('landscape').catch(() => {});
      }
    } catch (e) {}
  };
  if (wrap.requestFullscreen) {
    wrap.requestFullscreen().then(onEnter).catch(() => {
      wrap.classList.add('vod-pseudo-fs');
      onEnter();
    });
  } else if (wrap.webkitRequestFullscreen) {
    try {
      wrap.webkitRequestFullscreen();
      onEnter();
    } catch (e) {
      wrap.classList.add('vod-pseudo-fs');
      onEnter();
    }
  } else {
    // 不支持容器全屏的浏览器（如部分 iOS / 内置 WebView）自动降级为网页满屏，确保自定义按钮可用
    wrap.classList.add('vod-pseudo-fs');
    onEnter();
  }
}

function initCustomVodPlayer() {
  if (vodCustomPlayerInited) return;
  vodCustomPlayerInited = true;

  const wrap = document.getElementById('vodPlayerContainer');
  const v = document.getElementById('vodVideoPlayer');
  const playBtn = document.getElementById('vodPlayPauseBtn');
  const centerBtn = document.getElementById('vodCenterPlayBtn');
  const slider = document.getElementById('vodProgressSlider');
  const muteBtn = document.getElementById('vodMuteBtn');
  const volSlider = document.getElementById('vodVolSlider');
  const fsBtn = document.getElementById('vodFsBtn');
  const ctrlBar = document.getElementById('vodCustomControls');
  if (!wrap || !v) return;

  playBtn?.addEventListener('click', (e) => { e.stopPropagation(); toggleVodPlayPause(); });
  centerBtn?.addEventListener('click', (e) => { e.stopPropagation(); toggleVodPlayPause(); });
  fsBtn?.addEventListener('click', (e) => { e.stopPropagation(); toggleVodContainerFullscreen(); });
  ctrlBar?.addEventListener('click', (e) => { e.stopPropagation(); showVodControlsTemporarily(true); });

  // 自动连播 & 跳片头尾开关：默认打开，记忆用户偏好
  const autoNextCb = document.getElementById('vodAutoNextCb');
  const skipIoCb = document.getElementById('vodSkipIoCb');
  if (autoNextCb) {
    const savedAn = localStorage.getItem('tvbox_vod_autonext');
    autoNextCb.checked = savedAn === null ? true : savedAn === '1';
    autoNextCb.addEventListener('change', () => {
      localStorage.setItem('tvbox_vod_autonext', autoNextCb.checked ? '1' : '0');
    });
  }
  const syncSkipGroupVisible = () => {
    const grp = document.getElementById('vodSkipToolsGroup');
    if (grp && skipIoCb) grp.classList.toggle('hidden', !skipIoCb.checked);
  };
  if (skipIoCb) {
    const savedSk = localStorage.getItem('tvbox_vod_skip_io');
    skipIoCb.checked = savedSk === null ? true : savedSk === '1';
    syncSkipGroupVisible();
    skipIoCb.addEventListener('change', () => {
      localStorage.setItem('tvbox_vod_skip_io', skipIoCb.checked ? '1' : '0');
      syncSkipGroupVisible();
      showToast(skipIoCb.checked ? '✅ 已开启跳片头尾' : '已关闭跳片头尾', 1800);
    });
  }

  // 播放器外部「剪片头 / 剪片尾 / 自定义时间戳 / 清除」绑定
  document.getElementById('vodSetIntroBtn')?.addEventListener('click', () => markCurrentAsVodIntro());
  document.getElementById('vodSetOutroBtn')?.addEventListener('click', () => markCurrentAsVodOutro());
  document.getElementById('vodClearSkipBtn')?.addEventListener('click', () => clearCurrentVodSkipConfig());
  const introInp = document.getElementById('vodIntroTimeInput');
  const outroInp = document.getElementById('vodOutroTimeInput');
  const bindSmartTimeInput = (inp, kind) => {
    if (!inp) return;
    inp.addEventListener('input', () => {
      const digits = inp.value.replace(/\D/g, '').slice(0, 4);
      if (digits.length >= 4) {
        inp.value = digits.slice(0, 2) + ':' + digits.slice(2, 4);
        applyCustomVodSkipTime(kind, inp.value);
      }
    });
    inp.addEventListener('change', () => applyCustomVodSkipTime(kind, inp.value));
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } });
  };
  bindSmartTimeInput(introInp, 'intro');
  bindSmartTimeInput(outroInp, 'outro');

  // 原生 <video controls> 播放器自带单击/双击与全屏控制

  wrap.addEventListener('mousemove', () => showVodControlsTemporarily(true));
  wrap.addEventListener('mouseleave', () => {
    if (v && !v.paused && !vodIsDraggingProg) {
      clearTimeout(vodCtrlHideTimer);
      vodCtrlHideTimer = setTimeout(() => {
        if (v && !v.paused && !vodIsDraggingProg) wrap.classList.add('vod-controls-hidden');
      }, 1200);
    }
  });

  // 进度条拖动 + 悬停/拖动时间气泡预览
  if (slider) {
    const tooltip = document.getElementById('vodProgTooltip');
    const showTipAtPct = (pct) => {
      if (!tooltip) return;
      const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 0;
      if (dur <= 0) { tooltip.classList.add('hidden'); return; }
      const clamped = Math.min(98, Math.max(2, pct));
      tooltip.textContent = formatVodTime((pct / 100) * dur);
      tooltip.style.left = clamped.toFixed(2) + '%';
      tooltip.classList.remove('hidden');
    };
    const hideTip = () => { if (tooltip) tooltip.classList.add('hidden'); };

    const startDrag = () => { vodIsDraggingProg = true; showVodControlsTemporarily(false); };
    const endDrag = () => {
      if (!vodIsDraggingProg) return;
      vodIsDraggingProg = false;
      hideTip();
      const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 0;
      if (dur > 0) {
        const target = (Number(slider.value) / 1000) * dur;
        v.currentTime = target;
      }
      showVodControlsTemporarily(true);
    };
    slider.addEventListener('mousemove', (e) => {
      const rect = slider.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100));
      showTipAtPct(pct);
    });
    slider.addEventListener('mouseleave', () => { if (!vodIsDraggingProg) hideTip(); });
    slider.addEventListener('pointerdown', startDrag);
    slider.addEventListener('touchstart', startDrag, { passive: true });
    slider.addEventListener('input', () => {
      vodIsDraggingProg = true;
      const pct = Math.min(100, Math.max(0, Number(slider.value) / 10));
      slider.style.setProperty('--prog-pct', pct.toFixed(2) + '%');
      showTipAtPct(pct);
      const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 0;
      const timeEl = document.getElementById('vodTimeText');
      if (timeEl && dur > 0) {
        timeEl.textContent = `${formatVodTime((pct / 100) * dur)} / ${formatVodTime(dur)}`;
      }
    });
    slider.addEventListener('change', endDrag);
    slider.addEventListener('pointerup', endDrag);
    slider.addEventListener('touchend', endDrag);
  }

  // 音量与静音
  muteBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (v.muted || v.volume === 0) {
      v.muted = false;
      if (v.volume === 0) v.volume = 0.8;
    } else {
      v.muted = true;
    }
    syncCustomVodVolumeUI();
    showVodControlsTemporarily(true);
  });
  volSlider?.addEventListener('input', () => {
    const val = Number(volSlider.value);
    v.volume = val;
    v.muted = val === 0;
    syncCustomVodVolumeUI();
    showVodControlsTemporarily(true);
  });

  // 监听原生 video 事件同步 UI
  v.addEventListener('play', syncCustomVodPlayState);
  v.addEventListener('pause', syncCustomVodPlayState);
  v.addEventListener('ended', syncCustomVodPlayState);
  v.addEventListener('volumechange', syncCustomVodVolumeUI);
  v.addEventListener('loadedmetadata', syncCustomVodProgressUI);
  v.addEventListener('durationchange', syncCustomVodProgressUI);
  v.addEventListener('timeupdate', syncCustomVodProgressUI);

  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) {
      try { screen.orientation?.unlock?.(); } catch (e) {}
    }
    syncVodFullscreenBtnUI();
  });
  document.addEventListener('webkitfullscreenchange', syncVodFullscreenBtnUI);

  // 键盘快捷键（播放界面展开时生效）
  document.addEventListener('keydown', (e) => {
    const stage = document.getElementById('vodInlineStage');
    if (!stage || stage.classList.contains('hidden')) return;
    const tag = (e.target && e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (e.code === 'Space') { e.preventDefault(); toggleVodPlayPause(); }
    else if (e.code === 'ArrowRight') { e.preventDefault(); seekVodRelative(5); showVodControlsTemporarily(true); }
    else if (e.code === 'ArrowLeft') { e.preventDefault(); seekVodRelative(-5); showVodControlsTemporarily(true); }
    else if (e.key === 'f' || e.key === 'F') { e.preventDefault(); toggleVodContainerFullscreen(); }
    else if (e.key === 'Escape' && wrap.classList.contains('vod-pseudo-fs')) { exitVodAnyFullscreen(); }
  });

  syncCustomVodVolumeUI();
  syncVodFullscreenBtnUI();
}

const VOD_SKIP_IO_KEY = 'tvbox_vod_skip_io_v1';
function getVodSkipConfig(movieKey) {
  const defCfg = (defaultVodSkipIntroSec > 0 || defaultVodSkipOutroSec > 0)
    ? { introSec: defaultVodSkipIntroSec, outroSec: defaultVodSkipOutroSec, isDefault: true }
    : null;
  if (!movieKey) return defCfg;
  try {
    const map = JSON.parse(localStorage.getItem(VOD_SKIP_IO_KEY) || '{}');
    if (Object.prototype.hasOwnProperty.call(map, movieKey)) {
      const item = map[movieKey];
      if (!item || item.disabled) return { introSec: 0, outroSec: 0, disabled: true };
      return item;
    }
    return defCfg;
  } catch (e) { return defCfg; }
}
function saveVodSkipConfig(movieKey, patch) {
  if (!movieKey) return;
  try {
    const map = JSON.parse(localStorage.getItem(VOD_SKIP_IO_KEY) || '{}');
    const hasCustom = Object.prototype.hasOwnProperty.call(map, movieKey);
    const prev = hasCustom
      ? map[movieKey]
      : { introSec: defaultVodSkipIntroSec, outroSec: defaultVodSkipOutroSec };
    const next = { ...prev, ...patch, ts: Date.now() };
    if (next.introSec > 0 || next.outroSec > 0) {
      next.disabled = false;
      map[movieKey] = next;
    } else {
      map[movieKey] = { introSec: 0, outroSec: 0, disabled: true, ts: Date.now() };
    }
    const entries = Object.entries(map).sort((a, b) => (b[1]?.ts || 0) - (a[1]?.ts || 0)).slice(0, 80);
    localStorage.setItem(VOD_SKIP_IO_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch (e) {}
}
function parseVodTimeInput(str) {
  const s = String(str || '').trim().replace(/：/g, ':');
  if (!s) return 0;
  if (/^\d{4}$/.test(s)) {
    const mm = Number(s.slice(0, 2));
    const ss = Number(s.slice(2, 4));
    return Math.min(3600, mm * 60 + ss);
  }
  if (/^\d{3}$/.test(s)) {
    const mm = Number(s.slice(0, 1));
    const ss = Number(s.slice(1, 3));
    return Math.min(3600, mm * 60 + ss);
  }
  if (/^\d+$/.test(s)) return Math.min(3600, Math.max(0, Number(s)));
  const parts = s.split(':').map(x => Number(x));
  if (parts.some(n => !Number.isFinite(n) || n < 0)) return -1;
  if (parts.length === 2) return Math.min(3600, parts[0] * 60 + parts[1]);
  if (parts.length === 3) return Math.min(7200, parts[0] * 3600 + parts[1] * 60 + parts[2]);
  return -1;
}

function applyCustomVodSkipTime(kind, rawStr) {
  const movieKey = activeVodMovie?.id || activeVodMovie?.title || '';
  if (!movieKey) return;
  const sec = parseVodTimeInput(rawStr);
  if (sec < 0) {
    showToast('时间格式无效，请输入如 01:30 或 90（秒）', 2400);
    syncVodSkipButtonsUI();
    return;
  }
  if (kind === 'intro') {
    saveVodSkipConfig(movieKey, { introSec: Math.floor(sec) });
    syncVodSkipButtonsUI();
    showToast(sec > 0 ? `✅ 已自定义跳过片头 ${formatVodTime(sec)}` : '已清除片头设置', 2200);
  } else {
    saveVodSkipConfig(movieKey, { outroSec: Math.floor(sec) });
    syncVodSkipButtonsUI();
    showToast(sec > 0 ? `✅ 已自定义提前 ${formatVodTime(sec)} 跳过片尾` : '已清除片尾设置', 2200);
  }
}

function syncVodSkipButtonsUI() {
  const introBtn = document.getElementById('vodSetIntroBtn');
  const outroBtn = document.getElementById('vodSetOutroBtn');
  const introInp = document.getElementById('vodIntroTimeInput');
  const outroInp = document.getElementById('vodOutroTimeInput');
  const clearBtn = document.getElementById('vodClearSkipBtn');
  const skipCb = document.getElementById('vodSkipIoCb');
  const grp = document.getElementById('vodSkipToolsGroup');
  if (grp && skipCb) grp.classList.toggle('hidden', !skipCb.checked);
  const movieKey = activeVodMovie?.id || activeVodMovie?.title || '';
  const cfg = getVodSkipConfig(movieKey);
  const introSec = Number(cfg?.introSec || 0);
  const outroSec = Number(cfg?.outroSec || 0);
  if (introBtn) {
    introBtn.textContent = '片头';
    introBtn.classList.toggle('active-mark', introSec > 0);
  }
  if (outroBtn) {
    outroBtn.textContent = '片尾';
    outroBtn.classList.toggle('active-mark', outroSec > 0);
  }
  if (introInp) introInp.value = introSec > 0 ? formatVodTime(introSec) : '';
  if (outroInp) outroInp.value = outroSec > 0 ? formatVodTime(outroSec) : '';
  if (clearBtn) {
    clearBtn.classList.toggle('hidden', !(introSec > 0 || outroSec > 0));
  }
}
function markCurrentAsVodIntro() {
  const v = document.getElementById('vodVideoPlayer');
  const movieKey = activeVodMovie?.id || activeVodMovie?.title || '';
  if (!v || !movieKey || !Number.isFinite(v.duration) || v.duration <= 0) {
    showToast('请等待视频加载后再设置片头', 2200);
    return;
  }
  const sec = Math.floor(v.currentTime);
  if (sec < 3 || sec >= v.duration - 15) {
    showToast('请拖动到片头结束位置再点击「设片头」', 2400);
    return;
  }
  saveVodSkipConfig(movieKey, { introSec: sec });
  syncVodSkipButtonsUI();
  showToast(`✅ 已记录本剧片头 (${formatVodTime(sec)})，后续集数自动跳过`, 2600);
}
function markCurrentAsVodOutro() {
  const v = document.getElementById('vodVideoPlayer');
  const movieKey = activeVodMovie?.id || activeVodMovie?.title || '';
  if (!v || !movieKey || !Number.isFinite(v.duration) || v.duration <= 0) {
    showToast('请等待视频加载后再设置片尾', 2200);
    return;
  }
  const remain = Math.floor(v.duration - v.currentTime);
  if (remain < 5 || remain >= v.duration - 15) {
    showToast('请拖动到片尾曲开始处再点击「设片尾」', 2400);
    return;
  }
  saveVodSkipConfig(movieKey, { outroSec: remain });
  syncVodSkipButtonsUI();
  showToast(`✅ 已记录本剧片尾 (提前 ${formatVodTime(remain)})，播到此处自动切下集`, 2800);
}
function clearCurrentVodSkipConfig() {
  const movieKey = activeVodMovie?.id || activeVodMovie?.title || '';
  if (!movieKey) return;
  saveVodSkipConfig(movieKey, { introSec: 0, outroSec: 0 });
  syncVodSkipButtonsUI();
  showToast('已清除本剧片头片尾设置', 2000);
}

const VOD_HISTORY_KEY = 'tvbox_vod_history_v1';
let vodHistorySyncTimer = null;
let vodHistoryPendingFlush = false;
let lastVodHistoryCloudPullAt = 0;

function getVodHistoryList() {
  try {
    const arr = JSON.parse(localStorage.getItem(VOD_HISTORY_KEY) || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch (e) { return []; }
}

function mergeCloudVodHistory(cloudList, pushLocalIfNewer = false) {
  try {
    const localList = getVodHistoryList();
    const map = new Map();
    for (const it of localList) {
      if (it && it.key) map.set(String(it.key), it);
    }
    let localHadNewer = false;
    for (const c of (Array.isArray(cloudList) ? cloudList : [])) {
      if (!c || !c.key) continue;
      const k = String(c.key);
      const prev = map.get(k);
      if (!prev || Number(c.updatedAt || 0) >= Number(prev.updatedAt || 0)) {
        map.set(k, c);
        if (c.timeSec > 0) saveVodWatchProgress(k, c.epIdx || 0, c.timeSec);
      } else {
        localHadNewer = true;
      }
    }
    if (localList.length > (cloudList || []).length) localHadNewer = true;
    const merged = Array.from(map.values())
      .sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0))
      .slice(0, Math.max(1, vodHistoryLimit));
    localStorage.setItem(VOD_HISTORY_KEY, JSON.stringify(merged));
    renderVodHistoryPanel();
    if (pushLocalIfNewer && localHadNewer && merged.length > 0) {
      syncVodHistoryToCloud(merged, false, true);
    }
  } catch (e) {}
}

async function pullVodHistoryFromCloud(force = false) {
  const token = localStorage.getItem('tvbox_token');
  if (!token) return;
  const now = Date.now();
  if (!force && now - lastVodHistoryCloudPullAt < 12000) return;
  lastVodHistoryCloudPullAt = now;
  try {
    const res = await fetch(API_BASE + '/api/vod/history', {
      headers: { 'Authorization': 'Bearer ' + token }
    });
    if (!res.ok) return;
    const data = await res.json();
    if (data.ok && Array.isArray(data.history)) {
      mergeCloudVodHistory(data.history, false);
    }
  } catch (e) {}
}

function syncVodHistoryToCloud(payloadList = null, isClear = false, immediate = false) {
  const token = localStorage.getItem('tvbox_token');
  if (!token) return;
  const doSend = (keepalive = false) => {
    vodHistoryPendingFlush = false;
    const body = isClear
      ? { action: 'clear' }
      : { action: 'sync', history: (payloadList || getVodHistoryList()).slice(0, Math.max(1, vodHistoryLimit)) };
    fetch(API_BASE + '/api/vod/history', {
      method: 'POST',
      keepalive,
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
      body: JSON.stringify(body)
    }).then(r => r.ok ? r.json() : null).then(d => {
      if (d && d.ok && Array.isArray(d.history) && !isClear) {
        mergeCloudVodHistory(d.history, false);
      }
    }).catch(() => {});
  };
  if (immediate || isClear) {
    if (vodHistorySyncTimer) { clearTimeout(vodHistorySyncTimer); vodHistorySyncTimer = null; }
    doSend(false);
    return;
  }
  vodHistoryPendingFlush = true;
  if (vodHistorySyncTimer) clearTimeout(vodHistorySyncTimer);
  vodHistorySyncTimer = setTimeout(() => {
    vodHistorySyncTimer = null;
    doSend(false);
  }, 4000);
}

// 切回前台自动拉取其它设备最新进度；离开/关闭页面时自动把最新进度刷到云端
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    pullVodHistoryFromCloud(false);
  } else if (document.visibilityState === 'hidden' && vodHistoryPendingFlush) {
    const token = localStorage.getItem('tvbox_token');
    if (token) {
      vodHistoryPendingFlush = false;
      fetch(API_BASE + '/api/vod/history', {
        method: 'POST',
        keepalive: true,
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
        body: JSON.stringify({ action: 'sync', history: getVodHistoryList().slice(0, Math.max(1, vodHistoryLimit)) })
      }).catch(() => {});
    }
  }
});

function saveVodHistoryEntry(movie, epIdx, epName, timeSec) {
  if (!movie || !movie.title) return;
  try {
    const key = String(movie.id || movie.title);
    const normTitle = String(movie.title || '').trim();
    const list = getVodHistoryList().filter(x => String(x.key) !== key && String(x.title || '').trim() !== normTitle);
    const vEl = document.getElementById('vodVideoPlayer');
    const durSec = (vEl && Number.isFinite(vEl.duration) && vEl.duration > 0) ? Math.floor(vEl.duration) : 0;
    const slimMovie = {
      id: movie.id || movie.title,
      title: movie.title,
      pic: movie.pic || '',
      remarks: movie.remarks || '',
      year: movie.year || '',
      type: movie.type || '',
      category: movie.category || '',
      rate: movie.rate || '',
      blurb: movie.blurb || '',
      sources: (movie.sources || movie.sortedSources || []).slice(0, 8)
    };
    list.unshift({
      key,
      title: movie.title,
      pic: movie.pic || '',
      epIdx: Number(epIdx || 0),
      epName: String(epName || ''),
      timeSec: Math.floor(Number(timeSec || 0)),
      durationSec: durSec,
      updatedAt: Date.now(),
      movie: slimMovie
    });
    const trimmed = list.slice(0, Math.max(1, vodHistoryLimit));
    localStorage.setItem(VOD_HISTORY_KEY, JSON.stringify(trimmed));
    renderVodHistoryPanel();
    syncVodHistoryToCloud(trimmed, false, false);
  } catch (e) {}
}

function renderContinueWatchingBar(list) {
  const card = document.getElementById('vodContinueWatchCard');
  if (!card) return;
  if (!Array.isArray(list) || list.length === 0) {
    card.classList.add('hidden');
    return;
  }
  const latest = list[0];
  const posterEl = document.getElementById('cwPoster');
  const titleEl = document.getElementById('cwTitle');
  const metaEl = document.getElementById('cwMeta');
  if (posterEl) {
    if (latest.pic) {
      posterEl.src = latest.pic;
      posterEl.style.display = 'block';
    } else {
      posterEl.style.display = 'none';
    }
  }
  if (titleEl) titleEl.textContent = latest.title || '最近观看';
  const mm = Math.floor((latest.timeSec || 0) / 60);
  const ss = String((latest.timeSec || 0) % 60).padStart(2, '0');
  const timeLabel = latest.timeSec > 5 ? `${mm}:${ss}` : '刚开始';
  if (metaEl) metaEl.textContent = `${latest.epName || '正片'} · ${timeLabel}`;
  card.classList.remove('hidden');
}

function renderVodHistoryPanel() {
  const list = getVodHistoryList().slice(0, Math.max(1, vodHistoryLimit));
  renderContinueWatchingBar(list);
  const hlLbl = document.getElementById('vodHistoryLimitLabel');
  if (hlLbl) hlLbl.textContent = String(Math.max(1, vodHistoryLimit));
  const cntEl = document.getElementById('vodHistoryCount');
  if (cntEl) cntEl.textContent = String(list.length);
  const box = document.getElementById('vodHistoryList');
  if (!box) return;
  if (list.length === 0) {
    box.innerHTML = '<div class="muted-sm" style="padding:8px 0;">暂无播放历史记录</div>';
    return;
  }
  box.innerHTML = list.map((h, i) => {
    const mm = Math.floor((h.timeSec || 0) / 60);
    const ss = String((h.timeSec || 0) % 60).padStart(2, '0');
    const timeLabel = h.timeSec > 5 ? `看到 ${mm}:${ss}` : '刚开始看';
    return `
      <div class="vod-hist-item" onclick="playVodFromHistory(${i})">
        <img class="vod-hist-thumb" src="${escapeHtml(h.pic)}" alt="" referrerpolicy="no-referrer" onerror="this.style.visibility='hidden'">
        <div class="vod-hist-info">
          <div class="vod-hist-title" title="${escapeHtml(h.title)}">${escapeHtml(h.title)}</div>
          <div class="vod-hist-meta">${escapeHtml(h.epName || '正片')} · ${timeLabel}</div>
        </div>
      </div>`;
  }).join('');
}

function playVodFromHistory(histIdx) {
  const list = getVodHistoryList();
  const item = list[histIdx];
  if (!item || !item.movie) return;
  saveVodWatchProgress(item.key, item.epIdx, item.timeSec);
  document.getElementById('vodHistoryPanel')?.classList.add('hidden');
  openVodMovieObject(item.movie, -1);
}

// ================= V24 手机端投屏到电视（AirPlay / RemotePlayback / DLNA流地址兜底） =================
async function triggerVodCastToTv() {
  const v = document.getElementById('vodVideoPlayer');
  if (!v || !activeVodStreamUrl) {
    showToast('请先选择影片开始播放后再投屏', 2200);
    return;
  }
  // 1. iOS / Safari 原生 AirPlay
  if (typeof v.webkitShowPlaybackTargetPicker === 'function') {
    try {
      v.webkitShowPlaybackTargetPicker();
      return;
    } catch (e) {}
  }
  // 2. Chrome / Android W3C Remote Playback API
  if (v.remote && typeof v.remote.prompt === 'function') {
    try {
      await v.remote.prompt();
      return;
    } catch (e) {}
  }
  // 3. 通用兜底弹窗：系统无线投屏指引 + 一键复制当前 m3u8 流地址
  const modal = document.getElementById('vodCastModal');
  const codeEl = document.getElementById('vodCastStreamUrl');
  const copyBtn = document.getElementById('copyVodCastUrlBtn');
  if (codeEl) codeEl.textContent = activeVodStreamUrl;
  if (copyBtn) copyBtn.onclick = () => copyText(activeVodStreamUrl, copyBtn);
  if (modal) modal.classList.remove('hidden');
}


// ================= 会员参与所有活动明细渲染（核查中心） =================
function renderMineActivities() {
  const listEl = document.getElementById('mineActivityList');
  const sumEl = document.getElementById('mineActivitySummaryTxt');
  const badgeEl = document.getElementById('mineActivityTotalBadge');
  if (!listEl) return;

  const act = currentMemberActivities;
  const timeline = Array.isArray(act?.timeline) ? act.timeline : [];
  const summary = act?.summary || { totalBonusDays: 0, drawCount: 0, drawBonusDays: 0, inviteBonusDays: 0, totalRecords: 0 };

  if (badgeEl) {
    badgeEl.textContent = `累计获赠 +${Number(summary.totalBonusDays || 0)} 天`;
  }
  if (sumEl) {
    const parts = [];
    if (summary.drawCount > 0) parts.push(`抽奖 ${summary.drawCount} 次(+${summary.drawBonusDays}天)`);
    if (summary.inviteBonusDays > 0) parts.push(`邀请返利 +${summary.inviteBonusDays}天`);
    sumEl.textContent = parts.length > 0 ? parts.join(' · ') : '抽奖、邀请返利、用券与赠礼全记录';
  }

  const filtered = timeline.filter(it => {
    if (currentActivityFilter === 'all') return true;
    if (currentActivityFilter === 'lottery') return it.type === 'lottery';
    if (currentActivityFilter === 'invite') return it.type === 'invite';
    return it.type === 'coupon' || it.type === 'gift';
  });

  if (filtered.length === 0) {
    listEl.innerHTML = '<div style="text-align:center;padding:14px 0;">暂无相关活动参与记录</div>';
    return;
  }

  const drawsMap = new Map((act?.draws || []).map(d => [d.id, d]));

  listEl.innerHTML = filtered.map(it => {
    const hasDrawPoster = it.type === 'lottery' && it.drawId && drawsMap.has(it.drawId);
    const posterBtnHtml = hasDrawPoster
      ? `<button type="button" class="btn-outline btn-xs" style="margin-top:4px;padding:2px 8px;" onclick="openPosterByDrawId('${escapeHtml(it.drawId)}')">🖼️ 海报</button>`
      : '';
    const rewardCls = String(it.rewardText || '').startsWith('+') || String(it.rewardText || '').startsWith('-') ? 'ok' : 'wait';
    return `
      <div class="act-rich-card">
        <div class="act-rich-left">
          <div class="act-rich-head">
            <span class="act-badge ${escapeHtml(it.type)}">${escapeHtml(it.badge || '活动')}</span>
            <b class="act-title">${escapeHtml(it.title || '')}</b>
          </div>
          <div class="act-meta">${escapeHtml(it.detail || '')}${it.at ? ' · ' + formatDateTime(it.at) : ''}</div>
        </div>
        <div class="act-rich-right">
          <span class="act-reward ${rewardCls}">${escapeHtml(it.rewardText || '')}</span>
          ${posterBtnHtml}
        </div>
      </div>`;
  }).join('');
}

function openPosterByDrawId(drawId) {
  const d = (currentMemberActivities?.draws || []).find(x => x.id === drawId)
    || flipCardHistory.find(x => x.id === drawId);
  if (d) openFlipPosterModal(d);
}

// ================= 购后幸运抽奖前端交互与战绩海报（拼多多风格 · 简洁清晰） =================
function goBuyPlanFromFlip() {
  document.getElementById('flipCardModal')?.classList.add('hidden');
  switchView('home');
  setTimeout(() => {
    document.getElementById('plansAnchor')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 80);
}

function openFlipCardModal() {
  const modal = document.getElementById('flipCardModal');
  if (!modal) return;
  const fc = flipCardConfig;
  if (!fc || (!fc.active && !flipCardLatestDraw)) {
    showToast('当前抽奖活动暂未开启');
    return;
  }

  document.getElementById('fcModalTitle').textContent = '🎁 ' + getLotteryDisplayTitle(fc.title);
  document.getElementById('fcModalRuleBadge').textContent = '100%中奖 · 秒到账';
  modal.classList.remove('hidden');

  if (flipCardPendingOrders.length > 0 && fc.active) {
    flipCardActiveDraw = null;
    if (!flipCardPendingOrders.some(o => o.orderNo === flipCardActiveOrderNo)) {
      flipCardActiveOrderNo = flipCardPendingOrders[0].orderNo;
    }
    renderFlipLotteryModal();
  } else if (flipCardLatestDraw) {
    flipCardActiveDraw = flipCardLatestDraw;
    renderFlipLotteryModal();
  } else {
    flipCardActiveDraw = null;
    renderFlipLotteryModal();
  }
}

function selectFlipOrder(orderNo) {
  flipCardActiveOrderNo = orderNo;
  flipCardActiveDraw = null;
  renderFlipLotteryModal();
}

function renderFlipLotteryModal() {
  const fc = flipCardConfig || { totalCards: 9, minPercent: 10, maxPercent: 100 };
  const total = Number(fc.totalCards || 9);
  const availCnt = fc.active ? flipCardPendingOrders.length : 0;
  const draw = flipCardActiveDraw;
  const activeOrd = flipCardPendingOrders.find(o => o.orderNo === flipCardActiveOrderNo) || flipCardPendingOrders[0] || null;

  const planNameEl = document.getElementById('fcBoardPlanName');
  const progEl = document.getElementById('fcBoardProgress');
  const chanceEl = document.getElementById('fcBoardChanceBadge');
  const maxGiftEl = document.getElementById('fcBoardMaxGift');
  const pickerWrap = document.getElementById('fcOrderPickerWrap');
  const pickerPills = document.getElementById('fcOrderPickerPills');
  const grid = document.getElementById('fcCardsGrid');
  const lockedFoot = document.getElementById('fcLockedFooter');
  const resPanel = document.getElementById('fcResultPanel');

  // 1. 多笔待抽订单切换
  if (pickerWrap && pickerPills) {
    if (!draw && availCnt > 1) {
      pickerWrap.classList.remove('hidden');
      pickerPills.innerHTML = flipCardPendingOrders.map(o =>
        `<button type="button" class="live-ch-pill ${o.orderNo === activeOrd?.orderNo ? 'active' : ''}" onclick="selectFlipOrder('${escapeHtml(o.orderNo)}')">${escapeHtml(o.planName)} (${o.maxDays}天)</button>`
      ).join('');
    } else {
      pickerWrap.classList.add('hidden');
    }
  }

  // 2. 顶部状态栏
  if (draw) {
    const ti = getLotteryPrizeTierClient(draw.winPercent);
    if (planNameEl) planNameEl.textContent = `📦 ${draw.planName}（${draw.planBaseDays || 0}天）`;
    if (progEl) progEl.textContent = `全部奖项已揭晓 · 赠送天数已自动到账`;
    if (chanceEl) chanceEl.textContent = ti.badge;
    if (maxGiftEl) maxGiftEl.textContent = `送${draw.bonusDisplayDays}天`;
  } else if (activeOrd && availCnt > 0) {
    const minD = calcBonusDaysForPct(activeOrd.maxDays, fc.minPercent);
    const maxD = calcBonusDaysForPct(activeOrd.maxDays, fc.maxPercent);
    if (planNameEl) planNameEl.textContent = `📦 ${activeOrd.planName}（${activeOrd.maxDays}天）`;
    if (progEl) progEl.textContent = `点任意一格开奖 · 必送 ${minD}~${maxD} 天，秒到账！`;
    if (chanceEl) chanceEl.textContent = `剩 ${availCnt} 次抽奖`;
    if (maxGiftEl) maxGiftEl.textContent = `最高送${maxD}天`;
  } else {
    if (planNameEl) planNameEl.textContent = currentUser ? '暂无可用抽奖次数' : '买任意套餐送抽奖资格';
    if (progEl) progEl.textContent = `例：30天抽10%送3天 · 年卡抽100%送365天！`;
    if (chanceEl) chanceEl.textContent = '100%中奖';
    if (maxGiftEl) maxGiftEl.textContent = '最高买一送一';
  }

  // 3. 抽奖格面渲染（开奖后直接显示「等级 + 送X天 + 套餐X%」）
  if (grid) {
    grid.classList.toggle('cols-4', total === 12);
    let html = '';
    const samplePreview = [10, 20, 30, 40, 50, 60, 70, 80, 100];
    const baseDaysForCalc = Number(draw?.planBaseDays || activeOrd?.maxDays || 365);

    for (let i = 0; i < total; i++) {
      if (draw) {
        const isPicked = i === Number(draw.cardIndex);
        const pct = Array.isArray(draw.allCards) && draw.allCards[i] !== undefined ? Number(draw.allCards[i]) : samplePreview[i % samplePreview.length];
        const ti = getLotteryPrizeTierClient(pct);
        const daysNum = isPicked ? Number(draw.bonusDisplayDays) : calcBonusDaysForPct(baseDaysForCalc, pct);
        const cls = isPicked ? 'flipped' : 'revealed-unpicked';
        const subTag = pct >= 100 ? '买一送一 100%' : `套餐${pct}%`;
        html += `
          <button type="button" class="fc-card ${cls}" disabled>
            <div class="fc-card-face fc-card-front">
              <span class="fc-corner tl">✦</span>
              <span class="fc-corner br">✦</span>
              <div class="fc-medallion">抽</div>
              <span class="fc-tap">点我开奖</span>
            </div>
            <div class="fc-card-face fc-card-back">
              <span class="fc-card-top-tag">${ti.badge}</span>
              <div class="fc-card-val">送${daysNum}天</div>
              <span class="fc-card-lbl">${isPicked ? '已中·' : ''}${subTag}</span>
            </div>
          </button>`;
      } else if (availCnt > 0) {
        html += `
          <button type="button" class="fc-card" data-idx="${i}" onclick="flipBonusCardAt(${i})">
            <div class="fc-card-face fc-card-front">
              <span class="fc-corner tl">✦</span>
              <span class="fc-corner br">✦</span>
              <div class="fc-medallion">抽</div>
              <span class="fc-tap">点我开奖</span>
            </div>
            <div class="fc-card-face fc-card-back">
              <span class="fc-card-top-tag">幸运大奖</span>
              <div class="fc-card-val">?</div>
              <span class="fc-card-lbl">最高买一送一</span>
            </div>
          </button>`;
      } else {
        html += `
          <button type="button" class="fc-card fc-card-preview" onclick="goBuyPlanFromFlip()">
            <div class="fc-card-face fc-card-front">
              <span class="fc-corner tl">✦</span>
              <span class="fc-corner br">✦</span>
              <div class="fc-medallion">奖</div>
              <span class="fc-tap">购套餐可抽</span>
            </div>
            <div class="fc-card-face fc-card-back"></div>
          </button>`;
      }
    }
    grid.innerHTML = html;
  }

  // 4. 底部结果区
  if (draw) {
    lockedFoot?.classList.add('hidden');
    if (resPanel) {
      resPanel.classList.remove('hidden');
      const ti = getLotteryPrizeTierClient(draw.winPercent);
      document.getElementById('fcResultSummary').innerHTML =
        `🎊 恭喜抽中 <b style="color:#fbbf24;font-size:1.12rem;">${ti.badge}</b>（套餐${draw.winPercent}%）<br>` +
        `「${escapeHtml(draw.planName)}」额外 <b style="color:#10b981;font-size:1.2rem;">送 ${draw.bonusDisplayDays} 天</b> 已自动到账！`;
      document.getElementById('fcResultCountdown').textContent = availCnt > 0
        ? `✨ 还有 ${availCnt} 次抽奖机会，点击继续开奖`
        : '✅ 详细记录可在「会员 → 我的活动明细」核查';
      const nextBtn = document.getElementById('fcNextDrawBtn');
      if (nextBtn) {
        nextBtn.textContent = availCnt > 0 ? `🎁 继续抽奖 (${availCnt})` : '🛒 再买再抽';
      }
    }
  } else if (availCnt > 0) {
    lockedFoot?.classList.add('hidden');
    resPanel?.classList.add('hidden');
  } else {
    resPanel?.classList.add('hidden');
    lockedFoot?.classList.remove('hidden');
  }
}

let flippingInFlight = false;
async function flipBonusCardAt(cardIndex) {
  if (flippingInFlight || flipCardPendingOrders.length === 0) return;
  const tok = localStorage.getItem('tvbox_token');
  if (!tok) {
    showToast('请先登录后参与抽奖');
    openAuthModal(false);
    return;
  }
  flippingInFlight = true;
  try {
    const res = await apiFetch('/api/flip-card/flip', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + tok },
      body: JSON.stringify({ cardIndex, orderNo: flipCardActiveOrderNo })
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || '抽奖失败，请稍后重试', 3000);
      return;
    }
    flipCardActiveDraw = data.draw;
    flipCardLatestDraw = data.draw;
    flipCardPendingOrders = Array.isArray(data.pendingOrders) ? data.pendingOrders : [];
    flipCardHistory = Array.isArray(data.history) ? data.history : [data.draw, ...flipCardHistory];
    if (flipCardPendingOrders.length > 0) {
      flipCardActiveOrderNo = flipCardPendingOrders[0].orderNo;
    }
    showToast(data.message || `🎉 恭喜中奖，送 ${data.draw.bonusDisplayDays} 天已到账！`, 3800);
    renderFlipLotteryModal();
    renderFlipCardBanner();
    checkLoginState();
  } catch (e) {
    showToast('网络异常，请重试');
  } finally {
    flippingInFlight = false;
  }
}

function handleFlipResultPrimaryAction() {
  if (flipCardConfig && flipCardConfig.active && flipCardPendingOrders.length > 0) {
    flipCardActiveDraw = null;
    flipCardActiveOrderNo = flipCardPendingOrders[0].orderNo;
    renderFlipLotteryModal();
  } else {
    goBuyPlanFromFlip();
  }
}

function buildFlipShareUrl() {
  const u = new URL('https://898598.xyz/');
  u.searchParams.set('flip', '1');
  if (currentUser && currentUser.invite_code) {
    u.searchParams.set('ref', currentUser.invite_code);
  }
  return u.toString();
}

function shareFlipCardActivity() {
  const urlPlain = buildFlipShareUrl().replace(/^https?:\/\//i, '');
  const text = `🎁 898598.xyz-TVBox电视资源 订购抽大奖！高清大片+央卫视直播，100%中奖最高买一送一
👉 ${urlPlain}
（复制网址到浏览器打开）`;
  copyText(text);
}

function shareFlipCardResult(mode = 'text') {
  const draw = flipCardActiveDraw || flipCardLatestDraw;
  if (!draw) {
    shareFlipCardActivity();
    return;
  }
  if (mode === 'poster') {
    openFlipPosterModal(draw);
    return;
  }
  const ti = getLotteryPrizeTierClient(draw.winPercent);
  const urlPlain = buildFlipShareUrl().replace(/^https?:\/\//i, '');
  const text = `🎁 我在 898598.xyz-TVBox电视资源 抽奖喜中【${ti.tier}·送${draw.bonusDisplayDays}天】（套餐${draw.winPercent}%）已到账！你也来试试手气
👉 ${urlPlain}
（复制网址到浏览器打开）`;
  copyText(text);
}

let activeFlipPosterDataUrl = '';
async function openFlipPosterModal(draw) {
  const modal = document.getElementById('flipPosterModal');
  const loadingEl = document.getElementById('flipPosterLoading');
  const imgEl = document.getElementById('flipPosterImg');
  if (!modal) return;
  modal.classList.remove('hidden');
  if (loadingEl) { loadingEl.textContent = '正在合成战绩海报...'; loadingEl.classList.remove('hidden'); }
  if (imgEl) imgEl.classList.add('hidden');

  const ti = getLotteryPrizeTierClient(draw.winPercent);
  const dlBtn = document.getElementById('downloadFlipPosterBtn');
  if (dlBtn) {
    dlBtn.onclick = () => {
      if (!activeFlipPosterDataUrl) { showToast('海报尚未生成完成'); return; }
      const a = document.createElement('a');
      a.href = activeFlipPosterDataUrl;
      a.download = `TVBox电视资源_抽奖_${ti.tier}_送${draw.bonusDisplayDays}天.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      showToast('✅ 战绩海报已开始下载（手机端也可长按保存）', 2600);
    };
  }

  const shareUrl = buildFlipShareUrl();
  const W = 750, H = 1140;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const fontStack = '"PingFang SC", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, sans-serif';

  // 1. 拼多多红金喜庆渐变背景
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#b91c1c');
  bg.addColorStop(0.35, '#dc2626');
  bg.addColorStop(0.7, '#991b1b');
  bg.addColorStop(1, '#3b0709');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // 2. 放射金色光束
  const cx = W / 2, cy = 285;
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 24; i++) {
    const a1 = (i * 2 * Math.PI) / 24;
    const a2 = a1 + Math.PI / 24;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 560, a1, a2);
    ctx.closePath();
    ctx.fillStyle = 'rgba(253, 224, 71, 0.09)';
    ctx.fill();
  }
  ctx.restore();

  const glow = ctx.createRadialGradient(cx, cy, 20, cx, cy, 340);
  glow.addColorStop(0, 'rgba(254, 240, 138, 0.5)');
  glow.addColorStop(0.5, 'rgba(249, 115, 22, 0.22)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // 3. 顶部品牌胶囊
  drawRoundedRectPath(ctx, 115, 46, W - 230, 52, 26);
  ctx.fillStyle = 'rgba(42, 6, 8, 0.65)';
  ctx.fill();
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fef08a';
  ctx.font = `800 24px ${fontStack}`;
  ctx.fillText('📺 898598.xyz · TVBox电视资源', W / 2, 72);

  // 4. 喜报标题
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 34px ${fontStack}`;
  ctx.fillText(`🔥 购套餐幸运抽奖 · 喜中${ti.tier} 🔥`, W / 2, 152);

  // 5. 超大立体主奖数字：送 XXX 天
  ctx.save();
  ctx.shadowColor = 'rgba(127, 29, 29, 0.85)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 8;
  const numGrad = ctx.createLinearGradient(0, 195, 0, 355);
  numGrad.addColorStop(0, '#ffffff');
  numGrad.addColorStop(0.45, '#fef08a');
  numGrad.addColorStop(1, '#f59e0b');
  ctx.fillStyle = numGrad;
  ctx.font = `900 132px ${fontStack}`;
  ctx.fillText(`送 ${draw.bonusDisplayDays} 天`, W / 2, 282);
  ctx.restore();

  // 奖项印章
  ctx.save();
  ctx.translate(605, 202);
  ctx.rotate(0.18);
  drawRoundedRectPath(ctx, -92, -25, 184, 50, 12);
  ctx.fillStyle = '#fbbf24';
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = '#7f1d1d';
  ctx.font = `900 25px ${fontStack}`;
  ctx.fillText(ti.badge, 0, 1);
  ctx.restore();

  // 6. 到账高亮横幅
  drawRoundedRectPath(ctx, 56, 382, W - 112, 120, 22);
  const barGrad = ctx.createLinearGradient(56, 382, W - 56, 502);
  barGrad.addColorStop(0, '#10b981');
  barGrad.addColorStop(1, '#059669');
  ctx.fillStyle = barGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = `900 34px ${fontStack}`;
  ctx.fillText(`${ti.tier} · 套餐 ${draw.winPercent}% 时长已秒到账`, W / 2, 424);
  ctx.fillStyle = '#ecfdf5';
  ctx.font = `700 23px ${fontStack}`;
  ctx.fillText(`所购套餐：${draw.planName}（${draw.planBaseDays || 0}天）`, W / 2, 470);

  // 7. 奖项池透明卡片
  drawRoundedRectPath(ctx, 56, 532, W - 112, 152, 20);
  ctx.fillStyle = 'rgba(42, 6, 8, 0.56)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.45)';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  ctx.fillStyle = '#fef08a';
  ctx.font = `800 26px ${fontStack}`;
  ctx.fillText('🎁 买任意套餐即送 1 次幸运抽奖', W / 2, 576);
  ctx.fillStyle = '#f8fafc';
  ctx.font = `600 22px ${fontStack}`;
  ctx.fillText('小奖10% · 中奖30% · 大奖50% · 特等奖买一送一', W / 2, 620);
  ctx.fillStyle = '#fde68a';
  ctx.font = `700 21px ${fontStack}`;
  ctx.fillText(`高清大片 + ${currentLiveCount}台央卫视直播 · 注册即送会员`, W / 2, 658);

  // 8. 底部白色二维码卡片
  const qrCardTop = 718, qrCardH = 340;
  drawRoundedRectPath(ctx, 56, qrCardTop, W - 112, qrCardH, 26);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  const qrSrc = await generateLocalQrCanvas(shareUrl, 246);
  if (qrSrc) ctx.drawImage(qrSrc, 88, qrCardTop + 47, 246, 246);

  const rx = 362;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#b91c1c';
  ctx.font = `900 35px ${fontStack}`;
  ctx.fillText('扫码试试你的手气!', rx, qrCardTop + 88);

  ctx.fillStyle = '#d97706';
  ctx.font = `800 24px ${fontStack}`;
  ctx.fillText('🎁 100%中奖 · 最高买一送一', rx, qrCardTop + 140);

  drawRoundedRectPath(ctx, rx, qrCardTop + 172, 306, 44, 10);
  ctx.fillStyle = '#fef2f2';
  ctx.fill();
  ctx.fillStyle = '#991b1b';
  ctx.font = `800 21px ${fontStack}`;
  ctx.fillText(`${currentVodCount}条高清路线 + ${currentLiveCount}台央卫视直播`, rx + 12, qrCardTop + 194);

  ctx.fillStyle = '#475569';
  ctx.font = `600 20px ${fontStack}`;
  ctx.fillText('告别电视套娃 · 电视/手机全通用', rx, qrCardTop + 246);
  ctx.fillText('浏览器打开 898598.xyz', rx, qrCardTop + 278);

  // 9. 底部品牌口号
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(254, 240, 138, 0.85)';
  ctx.font = `700 21px ${fontStack}`;
  ctx.fillText('898598.xyz-TVBox电视资源（发就发 我就发）', W / 2, H - 36);

  try {
    activeFlipPosterDataUrl = canvas.toDataURL('image/png');
    if (imgEl) { imgEl.src = activeFlipPosterDataUrl; imgEl.classList.remove('hidden'); }
    if (loadingEl) loadingEl.classList.add('hidden');
  } catch (e) {
    if (loadingEl) loadingEl.textContent = '海报合成失败，请点击下方复制文案转发';
  }
}

function renderVodBlurbWithMore(rawText) {
  const el = document.getElementById('vodModalBlurb');
  if (!el) return;
  const full = String(rawText || '').replace(/\s+/g, ' ').trim();
  const limit = 35;
  if (full.length <= limit) {
    el.textContent = full;
    return;
  }
  const shortTxt = full.slice(0, limit) + '…';
  let expanded = false;
  const render = () => {
    el.textContent = expanded ? full : shortTxt;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'blurb-more-btn';
    btn.textContent = expanded ? '收起' : '更多';
    btn.onclick = () => { expanded = !expanded; render(); };
    el.appendChild(btn);
  };
  render();
}
