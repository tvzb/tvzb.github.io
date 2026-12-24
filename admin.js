function indexToRouteAlias(idx) {
  let n = Math.max(0, Number(idx) || 0);
  let letters = '';
  do {
    letters = String.fromCharCode(65 + (n % 26)) + letters;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return `路线${letters}`;
}

let adminToastTimer = null;
function showAdminToast(text, type = 'ok', duration = 2600) {
  const box = document.getElementById('adminCenterToast');
  if (!box) return;
  box.textContent = (type === 'ok' ? '✅ ' : (type === 'error' ? '❌ ' : '⏳ ')) + text;
  box.className = 'admin-center-toast ' + (type === 'ok' ? 'ok' : (type === 'error' ? 'error' : ''));
  box.classList.remove('hidden');
  clearTimeout(adminToastTimer);
  if (duration > 0) {
    adminToastTimer = setTimeout(() => box.classList.add('hidden'), duration);
  }
}

const API_BASE = 'https://898598.xyz';

function initPasswordToggles(root = document) {
  root.querySelectorAll('.pwd-toggle').forEach(btn => {
    if (btn.dataset.bound === '1') return;
    btn.dataset.bound = '1';
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-pwd-target');
      const input = id ? document.getElementById(id) : btn.parentElement?.querySelector('input');
      if (!input) return;
      const show = input.type === 'password' || (input.type === 'text' && btn.textContent === '👁');
      // 支持 type=password 与 type=text 的切换
      if (input.type === 'password') {
        input.type = 'text';
        btn.textContent = '🙈';
        btn.setAttribute('aria-label', '隐藏密码');
      } else {
        // 仅当原本是密码框语义时切回 password；cuPassword 默认为 text，用 data 标记
        if (input.dataset.wasPassword === '1' || input.id === 'adminPassword') {
          input.type = 'password';
        }
        btn.textContent = '👁';
        btn.setAttribute('aria-label', '显示密码');
      }
    });
  });
}


let adminToken = sessionStorage.getItem('tvbox_admin_token') || '';
let currentOrderStatus = '';
let currentTicketStatus = '';
let extendTargetEmail = '';
let currentReplyTicketNo = '';

function applyAdminBrandIcon(url) {
  const clean = String(url || '').trim();
  if (!clean || !/^https?:\/\//i.test(clean)) return;
  try { localStorage.setItem('tvbox_site_icon_url', clean); } catch (e) {}
  ['siteFavicon', 'siteShortcutIcon', 'siteAppleIcon'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.href = clean;
  });
  document.querySelectorAll('.brand-icon, .login-logo').forEach(el => {
    el.innerHTML = `<img src="${escapeHtml(clean)}" alt="icon" onerror="this.parentElement.textContent='📺'">`;
  });
}

async function initAdminPublicBrandIcon() {
  try {
    const cached = localStorage.getItem('tvbox_site_icon_url');
    if (cached) applyAdminBrandIcon(cached);
    const r = await fetch(API_BASE + '/api/public-config');
    if (r.ok) {
      const cfg = await r.json();
      if (cfg.siteIconUrl) applyAdminBrandIcon(cfg.siteIconUrl);
    }
  } catch (e) {}
}

document.addEventListener('DOMContentLoaded', () => {
  initPasswordToggles();
  initAdminPublicBrandIcon();
  if (adminToken) {
    showAdmin();
    loadAll();
  } else {
    showLogin();
  }

  document.getElementById('loginBtn').onclick = doLogin;
  document.getElementById('adminPassword').onkeydown = (e) => { if (e.key === 'Enter') doLogin(); };
  const doLogout = () => {
    sessionStorage.removeItem('tvbox_admin_token');
    adminToken = '';
    showLogin();
  };
  document.getElementById('logoutBtn').onclick = doLogout;
  document.getElementById('logoutBtnMobile')?.addEventListener('click', doLogout);
  document.getElementById('refreshBtn').onclick = loadAll;

  // 侧边栏导航切换
  document.querySelectorAll('.nav-item[data-tab]').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('.nav-item[data-tab]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const tab = btn.dataset.tab;
      const titleEl = document.getElementById('topbarPageTitle');
      const crumbEl = document.getElementById('topbarPageCrumb');
      const ico = btn.querySelector('.nav-ico')?.textContent || ''; const txt = btn.querySelector('.nav-txt')?.textContent || btn.textContent.trim(); if (titleEl) titleEl.textContent = (ico ? ico + ' ' : '') + txt;
      if (crumbEl && btn.dataset.crumb) crumbEl.textContent = btn.dataset.crumb;

      ['orders', 'users', 'tickets', 'recycle', 'survey', 'coupons', 'pricing', 'vodcfg', 'livecfg', 'livereview', 'weblive', 'testcfg', 'settings'].forEach(t => {
        const cap = t.charAt(0).toUpperCase() + t.slice(1);
        document.getElementById('panel' + cap)?.classList.toggle('hidden', tab !== t);
      });
      if (tab === 'orders') loadOrders();
      if (tab === 'users') loadUsers();
      if (tab === 'tickets') loadTickets();
      if (tab === 'recycle') loadRecycleBin();
      if (tab === 'survey') loadSurveyStats();
      if (tab === 'coupons') loadCoupons();
      if (tab === 'livecfg' || tab === 'testcfg') loadChannelConfig();
      if (tab === 'livereview') loadLiveReview();
      if (tab === 'weblive') loadWebLiveEditor();
      if (tab === 'settings') loadSiteSettings();
      if (tab === 'pricing') loadPricingConfig();
      if (tab === 'vodcfg') loadVodSitesConfig();
    };
  });

  // 订单筛选与搜索
  document.querySelectorAll('.order-filter').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('.order-filter').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentOrderStatus = btn.dataset.status;
      loadOrders();
    };
  });
  document.getElementById('searchOrderBtn').onclick = loadOrders;
  document.getElementById('orderSearch').onkeydown = (e) => { if (e.key === 'Enter') loadOrders(); };

  // 用户视图切换（常规会员 / 隐藏亲友）与搜索
  document.querySelectorAll('.user-view-tab').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('.user-view-tab').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentUserViewMode = btn.dataset.uview || 'normal';
      renderUsersTable();
    };
  });
  document.getElementById('searchUserBtn').onclick = () => loadUsers(document.getElementById('userSearch').value.trim());
  document.getElementById('userSearch').onkeydown = (e) => {
    if (e.key === 'Enter') loadUsers(document.getElementById('userSearch').value.trim());
  };

  // 工单筛选
  document.querySelectorAll('.ticket-filter').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('.ticket-filter').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentTicketStatus = btn.dataset.status;
      loadTickets();
    };
  });

  // 弹窗关闭
  document.querySelectorAll('.close').forEach(btn => {
    btn.onclick = () => document.getElementById(btn.dataset.close).classList.add('hidden');
  });

  document.getElementById('confirmExtendBtn').onclick = doExtend;
  document.getElementById('confirmReplyBtn').onclick = doReplyTicket;
  document.getElementById('openCreateCouponBtn').onclick = () => {
    document.getElementById('couponCreateMsg').textContent = '';
    document.getElementById('createCouponModal').classList.remove('hidden');
  };
  document.getElementById('confirmCreateCouponBtn').onclick = doCreateCoupon;

  document.getElementById('triggerWfBtn').onclick = () => {
    document.getElementById('wfMsg').textContent = '';
    document.getElementById('workflowModal').classList.remove('hidden');
  };
  document.getElementById('confirmTriggerWfBtn').onclick = doTriggerWorkflow;

  document.getElementById('addLiveGroupBtn')?.addEventListener('click', () => addConfigGroup('live'));
  document.getElementById('saveLiveCfgBtn')?.addEventListener('click', () => saveChannelConfig('liveCfgMsg'));
  document.getElementById('addTestGroupBtn')?.addEventListener('click', () => addConfigGroup('test'));
  document.getElementById('saveTestCfgBtn')?.addEventListener('click', () => saveChannelConfig('testCfgMsg'));
  document.getElementById('previewTestTxtBtn')?.addEventListener('click', previewTestTxt);
  document.getElementById('saveSiteSettingsBtn')?.addEventListener('click', saveSiteSettings);
  document.getElementById('setSiteIconUrl')?.addEventListener('input', updateAdminIconPreview);
  document.getElementById('setWechatQrUrl')?.addEventListener('input', updateAdminQrPreviews);
  document.getElementById('setAlipayQrUrl')?.addEventListener('input', updateAdminQrPreviews);
  document.getElementById('setGroupbuyRewardType')?.addEventListener('change', toggleGroupbuyRewardFields);
  document.getElementById('reloadLiveReviewBtn')?.addEventListener('click', loadLiveReview);
  document.getElementById('rollbackLiveBtn')?.addEventListener('click', rollbackLiveTxt);
  document.getElementById('liveReviewSearch')?.addEventListener('input', () => { liveReviewPage = 1; renderLiveReviewGrid(); });
  document.getElementById('liveReviewFilter')?.addEventListener('change', () => { liveReviewPage = 1; renderLiveReviewGrid(); });
  document.getElementById('liveReviewSelectAll')?.addEventListener('change', (e) => {
    const checked = e.target.checked;
    document.querySelectorAll('.lr-cb').forEach(cb => {
      cb.checked = checked;
      cb.closest('.shot-card')?.classList.toggle('selected', checked);
    });
    updateLiveReviewSelectedCount();
  });
  document.getElementById('batchDelLiveReviewBtn')?.addEventListener('click', batchDeleteLiveReview);
  document.getElementById('addIpBlBtn')?.addEventListener('click', addLiveIpBlacklist);
  document.getElementById('cleanByIpBlBtn')?.addEventListener('click', cleanLiveByIpBlacklist);
  document.querySelectorAll('#liveReviewSubTabs .tab-btn').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('#liveReviewSubTabs .tab-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const target = btn.dataset.lrtab;
      document.getElementById('lr-shots-panel')?.classList.toggle('hidden', target !== 'lr-shots-panel');
      document.getElementById('lr-ipbl-panel')?.classList.toggle('hidden', target !== 'lr-ipbl-panel');
      if (target === 'lr-ipbl-panel') loadLiveIpBlacklist();
    };
  });
  document.getElementById('mergeWebLiveBtn')?.addEventListener('click', mergeWebLiveFromWorkflow);
  document.getElementById('addWebLiveChBtn')?.addEventListener('click', addWebLiveChannelPrompt);
  document.getElementById('saveWebLiveBtn')?.addEventListener('click', saveWebLiveEditor);
  document.getElementById('refreshVodHotBtn')?.addEventListener('click', refreshVodHotCacheAdmin);
  document.getElementById('addApkVersionBtn')?.addEventListener('click', addApkVersionRow);
document.getElementById('addTutorialStepBtn')?.addEventListener('click', addTutorialStepRow);
  document.getElementById('addTierBtn')?.addEventListener('click', addEarlyBirdTier);
  document.getElementById('addPlanBtn')?.addEventListener('click', addNewPlanRow);
  document.getElementById('applyRecommendedPlansBtn')?.addEventListener('click', applyRecommendedPlansTemplate);
  document.getElementById('savePricingBtn')?.addEventListener('click', savePricingConfig);
  document.getElementById('reloadVodSitesBtn')?.addEventListener('click', () => loadVodSitesConfig(true));
  document.getElementById('triggerVodWfBtn')?.addEventListener('click', () => {
    document.getElementById('vodWfMsg').textContent = '';
    document.getElementById('vodWorkflowModal').classList.remove('hidden');
  });
  document.getElementById('confirmTriggerVodWfBtn')?.addEventListener('click', doTriggerVodWorkflow);
  document.getElementById('addVodSiteBtn')?.addEventListener('click', addVodSiteRow);
  document.getElementById('autoMaskVodBtn')?.addEventListener('click', autoMaskVodAliases);
  document.getElementById('saveVodSitesBtn')?.addEventListener('click', saveVodSitesConfig);
  document.getElementById('adminTicketSelectAll')?.addEventListener('change', (e) => {
    document.querySelectorAll('.admin-tk-cb').forEach(cb => { cb.checked = e.target.checked; });
  });
  document.getElementById('adminBatchDelTicketsBtn')?.addEventListener('click', adminBatchDeleteTickets);
  document.getElementById('orderSelectAll')?.addEventListener('change', (e) => {
    document.querySelectorAll('.order-cb').forEach(cb => { cb.checked = e.target.checked; });
  });
  document.getElementById('batchDelOrdersBtn')?.addEventListener('click', batchDeleteOrders);
  document.getElementById('userSelectAll')?.addEventListener('change', (e) => {
    document.querySelectorAll('.user-cb').forEach(cb => { cb.checked = e.target.checked; });
  });
  document.getElementById('batchDelUsersBtn')?.addEventListener('click', batchDeleteUsers);
  document.getElementById('refreshRecycleBtn')?.addEventListener('click', loadRecycleBin);
  document.getElementById('refreshSurveyBtn')?.addEventListener('click', loadSurveyStats);
  document.getElementById('openCreateUserBtn')?.addEventListener('click', () => {
    document.getElementById('cuAccount').value = '';
    document.getElementById('cuPassword').value = '';
    document.getElementById('cuNote').value = '';
    document.getElementById('cuMsg').textContent = '';
    document.getElementById('cuResultBox').classList.add('hidden');
    document.getElementById('createUserModal').classList.remove('hidden');
  });
  document.getElementById('confirmCreateUserBtn')?.addEventListener('click', doCreateUserAdmin);
  document.getElementById('purgeAllRecycleBtn')?.addEventListener('click', () => purgeRecycleItem('', true));
  document.querySelectorAll('#settingsSubTabs .tab-btn').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('#settingsSubTabs .tab-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      document.querySelectorAll('.settings-subpanel').forEach(p => p.classList.toggle('active', p.id === btn.dataset.stab));
    };
  });
});

function showLogin() {
  document.getElementById('loginPage').classList.remove('hidden');
  document.getElementById('adminPage').classList.add('hidden');
}

function showAdmin() {
  document.getElementById('loginPage').classList.add('hidden');
  document.getElementById('adminPage').classList.remove('hidden');
}

async function doLogin() {
  const password = document.getElementById('adminPassword').value.trim();
  const msg = document.getElementById('loginMsg');
  msg.textContent = '';
  msg.className = 'msg';
  if (!password) { msg.textContent = '请输入密码'; msg.classList.add('error'); return; }

  try {
    const res = await fetch(API_BASE + '/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password })
    });
    const data = await res.json();
    if (!res.ok) { msg.textContent = data.error || '登录失败'; msg.classList.add('error'); return; }
    adminToken = data.token;
    sessionStorage.setItem('tvbox_admin_token', adminToken);
    showAdmin();
    loadAll();
  } catch (e) {
    msg.textContent = '网络错误，请检查 API 地址';
    msg.classList.add('error');
  }
}

function authHeaders() {
  return {
    'Content-Type': 'application/json',
    'Authorization': 'Bearer ' + adminToken
  };
}

async function apiFetch(path, options = {}) {
  const res = await fetch(API_BASE + path, { ...options, headers: authHeaders() });
  if (res.status === 403) {
    sessionStorage.removeItem('tvbox_admin_token');
    adminToken = '';
    showLogin();
    throw new Error('登录已过期');
  }
  return res;
}

async function loadAll() {
  await Promise.all([loadStats(), loadOrders()]);
}

async function loadStats() {
  try {
    const res = await apiFetch('/api/admin/stats');
    const data = await res.json();
    if (!data.ok) return;
    const s = data.stats;
    document.getElementById('statUsers').textContent = s.totalUsers;
    document.getElementById('statActiveVod').textContent = s.activeVodUsers;
    document.getElementById('statActiveLive').textContent = s.activeLiveUsers;
    document.getElementById('statPending').textContent = s.pendingOrders;
    document.getElementById('statOpenTickets').textContent = s.openTickets ?? 0;
    document.getElementById('statToday').textContent = s.todayOrders;
    document.getElementById('statRevenue').textContent = '¥' + (s.totalRevenue ?? 0);
    const bPend = document.getElementById('navBadgePending');
    if (bPend) { bPend.textContent = s.pendingOrders ?? 0; bPend.classList.toggle('zero', !(s.pendingOrders > 0)); }
    const bTick = document.getElementById('navBadgeTickets');
    if (bTick) { bTick.textContent = s.openTickets ?? 0; bTick.classList.toggle('zero', !(s.openTickets > 0)); }
  } catch (e) {}
}

// ================= 1. 订单管理与详情 =================
async function loadOrders() {
  try {
    const params = new URLSearchParams();
    if (currentOrderStatus) params.set('status', currentOrderStatus);
    const q = document.getElementById('orderSearch').value.trim();
    if (q) params.set('q', q);
    const qs = params.toString() ? '?' + params.toString() : '';

    const res = await apiFetch('/api/admin/orders' + qs);
    const data = await res.json();
    const tbody = document.getElementById('ordersBody');
    if (!data.orders || data.orders.length === 0) {
      tbody.innerHTML = '<tr><td colspan="10" style="text-align:center;color:#94a3b8;">暂无订单</td></tr>';
      return;
    }
    tbody.innerHTML = data.orders.map(o => {
      const statusText = { pending: '待审核', approved: '已开通', rejected: '已驳回' }[o.status] || o.status;
      const couponHtml = o.coupon_code ? `<br><span class="muted" style="font-size:0.75rem;">券:${escapeHtml(o.coupon_code)} (-¥${o.discount_amount || 0})</span>` : '';
      let actions = `<button class="btn-sm btn-detail" onclick="openOrderDetail('${o.order_no}')">详情</button> <button class="btn-sm btn-reject" onclick="deleteOrdersWithPwd(['${escapeHtml(o.order_no)}'])">删除</button>`;
      if (o.status === 'pending') {
        actions = `
          <button class="btn-sm btn-approve" onclick="approveOrder('${o.order_no}')">开通</button>
          <button class="btn-sm btn-reject" onclick="rejectOrder('${o.order_no}')">驳回</button>
          ${actions}`;
      }
      return `<tr>
        <td><input type="checkbox" class="order-cb" value="${escapeHtml(o.order_no)}" style="width:auto;margin:0;"></td>
        <td><code style="font-size:0.78rem;margin:0;padding:2px 6px;">${escapeHtml(o.order_no)}</code></td>
        <td>${escapeHtml(o.email)}</td>
        <td>${escapeHtml(o.plan_name)}</td>
        <td><b>¥${o.amount}</b>${couponHtml}</td>
        <td>${escapeHtml(o.pay_method)}</td>
        <td>${escapeHtml(o.pay_last6)}</td>
        <td class="status-${o.status}">${statusText}</td>
        <td>${formatTime(o.created_at)}</td>
        <td><div class="action-btns">${actions}</div></td>
      </tr>`;
    }).join('');
  } catch (e) {}
}

async function openOrderDetail(orderNo) {
  const modal = document.getElementById('orderDetailModal');
  const body = document.getElementById('orderDetailBody');
  body.innerHTML = '加载中...';
  modal.classList.remove('hidden');
  try {
    const res = await apiFetch('/api/admin/order/detail?orderNo=' + encodeURIComponent(orderNo));
    const data = await res.json();
    if (!data.ok) { body.innerHTML = data.error || '加载失败'; return; }
    const o = data.order;
    const u = data.user || {};
    body.innerHTML = `
      <div class="detail-kv">
        <b>订单编号</b><span>${escapeHtml(o.order_no)}</span>
        <b>用户邮箱</b><span>${escapeHtml(o.email)} (UID: ${o.user_id})</span>
        <b>购买套餐</b><span>${escapeHtml(o.plan_name)} (${escapeHtml(o.plan_code)})</span>
        <b>价格明细</b><span>原价 ¥${o.original_amount || o.amount} | 优惠 -¥${o.discount_amount || 0} (${escapeHtml(o.coupon_code || '无')}) | <b>实付 ¥${o.amount}</b></span>
        <b>支付凭证</b><span>${escapeHtml(o.pay_method)} · 尾号 <b>${escapeHtml(o.pay_last6)}</b></span>
        <b>当前状态</b><span class="status-${o.status}">${o.status}</span>
        <b>下单时间</b><span>${formatFullTime(o.created_at)}</span>
        <b>处理时间</b><span>${o.handled_at ? formatFullTime(o.handled_at) : '未处理'}</span>
        <b>处理备注</b><span>${escapeHtml(o.admin_note || '-')}</span>
        <b>用户当前权益</b><span>点播至 ${formatDate(u.vod_expire_at)} / 直播至 ${formatDate(u.live_expire_at)}</span>
      </div>
    `;
  } catch (e) {
    body.innerHTML = '加载失败';
  }
}

async function approveOrder(orderNo) {
  if (!confirm('确认已收到款项并开通此订单？')) return;
  const res = await apiFetch('/api/admin/order/approve', { method: 'POST', body: JSON.stringify({ orderNo }) });
  const data = await res.json();
  alert(data.message || data.error);
  loadAll();
}

async function rejectOrder(orderNo) {
  const note = prompt('请输入驳回原因（可选）：', '未核实到对应尾号账单');
  if (note === null) return;
  const res = await apiFetch('/api/admin/order/reject', { method: 'POST', body: JSON.stringify({ orderNo, note }) });
  const data = await res.json();
  alert(data.message || data.error);
  loadAll();
}

// ================= 2. 会员管理与深度详情（支持常规/隐藏亲友分栏） =================
let currentUserViewMode = 'normal';
let allLoadedUsers = [];

function formatRemainDurationLabel(vodExp, liveExp) {
  const maxExp = Math.max(Number(vodExp || 0), Number(liveExp || 0));
  const now = Date.now();
  if (maxExp <= now) return '已到期';
  const days = Math.ceil((maxExp - now) / (24 * 3600 * 1000));
  if (days >= 10000) return '永久';
  if (days >= 1600) return Math.round(days / 365) + '年';
  if (days >= 650) return '2年';
  if (days >= 330) return '1年';
  if (days >= 150) return '半年';
  return days + '天';
}

async function loadUsers(q = '') {
  try {
    let path = '/api/admin/users';
    if (q) path += '?q=' + encodeURIComponent(q);
    const res = await apiFetch(path);
    const data = await res.json();
    allLoadedUsers = Array.isArray(data.users) ? data.users : [];
    const hCnt = allLoadedUsers.filter(u => u.is_hidden).length;
    const hb = document.getElementById('hiddenUsersCountBadge');
    if (hb) hb.textContent = String(hCnt);
    renderUsersTable();
    loadPhoneRegRequests();
  } catch (e) {}
}

let phoneRegGiftOptionsState = [30, 90, 180, 365, 1825];
let phoneRegDefaultTrialState = 10;

async function loadPhoneRegRequests() {
  const box = document.getElementById('pendingPhoneRegBox');
  const listEl = document.getElementById('pendingPhoneRegList');
  const cntEl = document.getElementById('pendingPhoneRegCount');
  if (!box || !listEl) return;
  try {
    const res = await apiFetch('/api/admin/reg-requests');
    const data = await res.json();
    if (!data.ok) return;
    phoneRegGiftOptionsState = Array.isArray(data.giftOptions) && data.giftOptions.length ? data.giftOptions : [30, 90, 180, 365, 1825];
    phoneRegDefaultTrialState = Number(data.defaultTrialDays ?? 10) || 10;
    const reqs = Array.isArray(data.requests) ? data.requests : [];
    const pending = reqs.filter(r => r.status === 'pending');
    const recentHandled = reqs.filter(r => r.status !== 'pending').slice(0, 5);
    if (cntEl) cntEl.textContent = String(pending.length);
    const navBadge = document.getElementById('navBadgePendingReg');
    if (navBadge) {
      navBadge.textContent = String(pending.length);
      navBadge.classList.toggle('zero', pending.length === 0);
    }
    if (pending.length === 0 && recentHandled.length === 0) {
      box.classList.add('hidden');
      return;
    }
    box.classList.remove('hidden');
    const fmtGift = (d) => d >= 3650 ? '永久' : (d === 1825 ? '5年' : (d === 365 ? '1年' : (d === 180 ? '半年' : `${d}天`)));
    const renderRow = (r) => {
      const isPending = r.status === 'pending';
      const badge = isPending
        ? '<span class="status-pending">⏳ 待审核</span>'
        : (r.status === 'approved'
            ? `<span class="status-approved">✅ 已通过(+${r.giftedDays || 0}天 · ${escapeHtml(r.handledBy || '')})</span>`
            : (r.status === 'auto_approved'
                ? `<span class="status-approved">⚡ 直通(+${r.giftedDays || 0}天)</span>`
                : `<span class="status-rejected">❌ 已拒绝(${escapeHtml(r.handledBy || '')})</span>`));
      const uid = Number(r.userId || 0);
      const actions = isPending
        ? `<div class="action-btns" style="margin-top:6px;flex-wrap:wrap;">
             ${phoneRegGiftOptionsState.map(d => `<button class="btn-sm btn-extend" onclick="handlePhoneRegAdmin('${escapeHtml(r.reqId)}', 'approve', ${d}, ${uid})">🎁 +${fmtGift(d)}</button>`).join('')}
             <button class="btn-sm btn-detail" onclick="handlePhoneRegCustomDays('${escapeHtml(r.reqId)}', '${escapeHtml(r.phone)}', ${uid})">自定义</button>
             <button class="btn-sm btn-reject" onclick="handlePhoneRegAdmin('${escapeHtml(r.reqId)}', 'reject', 0, ${uid})">❌ 拒绝</button>
           </div>`
        : '';
      return `<div style="background:#131a2a;border:1px solid rgba(148,163,184,0.16);border-radius:10px;padding:10px 12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;font-size:0.86rem;">
          <div>
            <b>📞 ${escapeHtml(r.phone)}</b>
            &nbsp;·&nbsp; <span style="color:#fbbf24;font-weight:700;">🙋 你是谁：${escapeHtml(r.who || '未填写')}</span>
            &nbsp;·&nbsp; <span class="muted">IP: ${escapeHtml(r.registerIp || '-')}</span>
            &nbsp;·&nbsp; <span class="muted">${formatTime(r.createdAt)}</span>
          </div>
          <div>${badge}</div>
        </div>
        ${actions}
      </div>`;
    };
    listEl.innerHTML = [...pending, ...recentHandled].map(renderRow).join('');
  } catch (e) {}
}

async function handlePhoneRegAdmin(reqId, action, days, userId = 0) {
  if (action === 'reject' && !confirm('确定拒绝该手机注册并封禁账号吗？')) return;
  try {
    const res = await apiFetch('/api/admin/reg-requests/handle', {
      method: 'POST',
      body: JSON.stringify({ reqId, action, days, userId })
    });
    const data = await res.json();
    if (!res.ok) { showAdminToast(data.error || '操作失败', 'error', 3000); return; }
    showAdminToast(data.message || '已处理并同步 TG', 'ok', 2800);
    loadUsers(document.getElementById('userSearch')?.value.trim() || '');
  } catch (e) {
    showAdminToast('网络错误，请稍后重试', 'error', 2600);
  }
}

async function handlePhoneRegCustomDays(reqId, phone, userId = 0) {
  const raw = prompt(`给亲友 ${phone} 赠送多少天会员？`, '180');
  if (raw === null) return;
  const d = Math.floor(Number(raw));
  if (!Number.isFinite(d) || d < 1 || d > 36500) {
    showAdminToast('请输入 1 ~ 36500 之间的有效天数', 'error', 2600);
    return;
  }
  await handlePhoneRegAdmin(reqId, 'approve', d, userId);
}

async function bindTgWebhookFromAdmin() {
  const btn = document.getElementById('bindTgWebhookBtn');
  if (btn) { btn.disabled = true; btn.textContent = '绑定中...'; }
  try {
    const res = await apiFetch('/api/admin/tg-webhook/bind', { method: 'POST' });
    const data = await res.json();
    if (!res.ok) {
      showAdminToast(data.error || 'TG 回调绑定失败', 'error', 3500);
    } else {
      showAdminToast(data.message || 'TG 审核回调绑定成功！', 'ok', 3500);
    }
  } catch (e) {
    showAdminToast('网络错误', 'error', 2400);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '🔗 一键绑定 TG 审核回调'; }
  }
}

function setPhoneRegQuickDeadline(hours) {
  const inp = document.getElementById('setPhoneRegisterDeadline');
  if (!inp) return;
  if (!hours || hours <= 0) {
    inp.value = '';
    return;
  }
  const dt = new Date(Date.now() + hours * 3600 * 1000);
  const pad = n => String(n).padStart(2, '0');
  inp.value = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

function renderUsersTable() {
  const tbody = document.getElementById('usersBody');
  const sumBox = document.getElementById('hiddenUsersSummaryBox');
  const sumList = document.getElementById('hiddenUsersSummaryList');
  const adminVips = allLoadedUsers.filter(u => Boolean(u.is_admin_member));
  const avBadge = document.getElementById('adminVipCountBadge');
  if (avBadge) avBadge.textContent = String(adminVips.length);
  const avList = document.getElementById('adminVipSummaryList');
  if (avList) {
    avList.innerHTML = adminVips.length > 0
      ? adminVips.map(u => `<span class="ch-chip" style="border-color:rgba(192,132,252,0.45);">👑 ${escapeHtml(u.email)}${u.admin_note ? '（' + escapeHtml(u.admin_note) + '）' : ''} <a href="javascript:void(0)" style="color:#f87171;margin-left:6px;" onclick="toggleAdminVipMember(${u.id}, false)">移除</a></span>`).join('')
      : '<span class="muted">暂未设置测试管理员（最多可设 3 名）</span>';
  }
  const list = allLoadedUsers.filter(u => currentUserViewMode === 'hidden' ? Boolean(u.is_hidden) : !u.is_hidden);

  if (sumBox && sumList) {
    if (currentUserViewMode === 'hidden') {
      sumBox.classList.remove('hidden');
      sumList.innerHTML = list.length > 0
        ? list.map(u => {
            const label = (u.admin_note || u.email) + ' - ' + formatRemainDurationLabel(u.vod_expire_at, u.live_expire_at);
            return `<span class="ch-chip" style="cursor:pointer;" onclick="openUserDetail(${u.id})">${escapeHtml(label)}</span>`;
          }).join('')
        : '<span class="muted">暂无隐藏亲友账号</span>';
    } else {
      sumBox.classList.add('hidden');
    }
  }

  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="11" style="text-align:center;color:#94a3b8;">暂无用户</td></tr>';
    return;
  }
  const now = Date.now();
  tbody.innerHTML = list.map(u => {
    const vodCls = u.vod_expire_at > now ? 'expire-active' : 'expire-dead';
    const liveCls = u.live_expire_at > now ? 'expire-active' : 'expire-dead';
    const stateHtml = u.is_admin_member
      ? '<span class="status-approved" style="background:rgba(168,85,247,0.2);color:#d8b4fe;">👑 管理员</span>'
      : (u.is_banned ? '<span class="status-rejected">已封禁</span>' : '<span class="status-approved">正常</span>');
    const adminVipBtn = u.is_admin_member
      ? `<button class="btn-sm btn-reject" onclick="toggleAdminVipMember(${u.id}, false)">取消管理</button>`
      : `<button class="btn-sm btn-extend" onclick="toggleAdminVipMember(${u.id}, true)">👑 设管理</button>`;
    const hideBtn = u.is_hidden
      ? `<button class="btn-sm btn-approve" onclick="toggleHideUser(${u.id}, false)">显示</button>`
      : `<button class="btn-sm btn-detail" onclick="toggleHideUser(${u.id}, true)">隐藏</button>`;
    return `<tr>
      <td><input type="checkbox" class="user-cb" value="${u.id}" style="width:auto;margin:0;"></td>
      <td>${u.id}</td>
      <td>${escapeHtml(u.email)}</td>
      <td><code style="font-size:0.78rem;margin:0;padding:2px 6px;">${escapeHtml(u.token || '-')}</code></td>
      <td><span class="muted">${escapeHtml(u.admin_note || '-')}</span></td>
      <td class="${vodCls}">${formatDate(u.vod_expire_at)}</td>
      <td class="${liveCls}">${formatDate(u.live_expire_at)}</td>
      <td>${stateHtml}</td>
      <td>${escapeHtml(u.register_ip || '-')}</td>
      <td>${u.last_active_at ? formatTime(u.last_active_at) : '-'}</td>
      <td>
        <div class="action-btns">
          <button class="btn-sm btn-detail" onclick="openUserDetail(${u.id})">详情</button>
          <button class="btn-sm btn-extend" onclick="openExtend('${escapeHtml(u.email)}')">延长</button>
          ${adminVipBtn}
          ${hideBtn}
          <button class="btn-sm btn-reject" onclick="deleteUsersWithPwd([${u.id}], '${escapeHtml(u.email)}')">删除</button>
        </div>
      </td>
    </tr>`;
  }).join('');
}

async function toggleHideUser(userId, hidden) {
  try {
    const res = await apiFetch('/api/admin/user/toggle-hide', {
      method: 'POST',
      body: JSON.stringify({ id: userId, hidden })
    });
    const data = await res.json();
    if (!res.ok) { showAdminToast(data.error || '操作失败', 'error', 2600); return; }
    showAdminToast(data.message || '已更新', 'ok', 2000);
    loadUsers(document.getElementById('userSearch').value.trim());
  } catch (e) { showAdminToast('网络错误', 'error', 2400); }
}

async function openUserDetail(userId) {
  const modal = document.getElementById('userDetailModal');
  const body = document.getElementById('userDetailBody');
  body.innerHTML = '加载中...';
  modal.classList.remove('hidden');

  try {
    const res = await apiFetch('/api/admin/user/detail?id=' + userId);
    const data = await res.json();
    if (!data.ok) { body.innerHTML = data.error || '加载失败'; return; }
    const u = data.user;
    const ipLim = Number(data.ipLimit24h ?? 6);
    const banUntilTxt = (u.is_banned && data.banUntil > Date.now()) ? ` <span style="color:#f59e0b;">(自动解封：${formatFullTime(data.banUntil)})</span>` : '';
    const ipWarn = (ipLim > 0 && data.ip24hCount >= ipLim) ? `<span style="color:#ef4444;font-weight:700;">${data.ip24hCount} / ${ipLim} 个 (超限/预警!)</span>${banUntilTxt}` : `${data.ip24hCount}${ipLim > 0 ? ' / ' + ipLim : ''} 个${banUntilTxt}`;

    const ordersHtml = (data.orders || []).length
      ? data.orders.map(o => `<div class="mini-row"><span>${escapeHtml(o.order_no)} · ${escapeHtml(o.plan_name)} (¥${o.amount})</span><span class="status-${o.status}">${o.status}</span></div>`).join('')
      : '<div class="muted">无订单记录</div>';

    const logsHtml = (data.recentLogs || []).length
      ? data.recentLogs.map(l => `<div class="mini-row"><span>${escapeHtml(l.ip)} (${escapeHtml(l.region || '-')}) · ${escapeHtml(l.endpoint)}</span><span class="muted">${formatTime(l.created_at)}</span></div>`).join('')
      : '<div class="muted">暂无订阅拉取记录</div>';

    body.innerHTML = `
      <div class="detail-kv">
        <b>用户 ID / 邮箱</b><span>#${u.id} · ${escapeHtml(u.email)}</span>
        <b>专属 Token</b><span><code style="margin:0;padding:2px 6px;">${escapeHtml(u.token)}</code> <button class="btn-sm btn-reject" style="margin-left:6px;" onclick="resetUserToken(${u.id})">重置 Token</button> <button class="btn-sm btn-extend" style="margin-left:4px;" onclick="resetUserPassword(${u.id})">重置随机密码</button></span>
        <b>点播 / 直播到期</b><span>点播：${formatDate(u.vod_expire_at)} &nbsp;|&nbsp; 直播：${formatDate(u.live_expire_at)}</span>
        <b>注册 IP / 24h IP数</b><span>${escapeHtml(u.register_ip || '-')} &nbsp;|&nbsp; 近24h活跃IP：${ipWarn}</span>
        <b>注册时间</b><span>${formatFullTime(u.created_at)}</span>
      </div>

      <label>精确设定到期日期（留空则不修改）
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:6px;">
          <span class="muted">点播至</span>
          <input id="editVodDate" type="date" value="${u.vod_expire_at > 0 ? formatDate(u.vod_expire_at) : ''}" style="width:155px;margin-top:0;">
          <span class="muted">直播至</span>
          <input id="editLiveDate" type="date" value="${u.live_expire_at > 0 ? formatDate(u.live_expire_at) : ''}" style="width:155px;margin-top:0;">
          <button class="secondary" style="padding:8px 14px;" onclick="saveUserExactExpire(${u.id})">更新到期日</button>
        </div>
      </label>

      <label>账号状态、点播平台名称与管理员备注
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px;">
          <select id="editUserBanned" style="width:118px;margin-top:0;">
            <option value="0" ${!u.is_banned ? 'selected' : ''}>正常启用</option>
            <option value="1" ${u.is_banned ? 'selected' : ''}>封禁暂停</option>
          </select>
          <select id="editUserVodMask" style="width:155px;margin-top:0;" title="点播平台名称显示方式">
            <option value="default" ${(data.vodMaskMode || 'default') === 'default' ? 'selected' : ''}>平台名：跟随后台</option>
            <option value="show" ${data.vodMaskMode === 'show' ? 'selected' : ''}>平台名：显示（内部真实名称）</option>
            <option value="hide" ${data.vodMaskMode === 'hide' ? 'selected' : ''}>平台名：隐藏（对外脱敏代号）</option>
          </select>
          <input id="editUserNote" type="text" value="${escapeHtml(u.admin_note || '')}" placeholder="填写内部备注..." style="flex:1;min-width:140px;margin-top:0;">
          <button class="primary" style="padding:8px 14px;" onclick="saveUserStatus(${u.id})">保存</button>
        </div>
      </label>

      <div style="margin-top:14px;"><b>历史订单 (${data.orders.length})</b><div class="mini-list">${ordersHtml}</div></div>
      <div style="margin-top:12px;"><b>最近订阅拉取日志 (${data.recentLogs.length})</b><div class="mini-list">${logsHtml}</div></div>
    `;
  } catch (e) {
    body.innerHTML = '加载失败';
  }
}

async function saveUserStatus(userId) {
  try {
    const isBanned = document.getElementById('editUserBanned').value === '1';
    const vodMaskMode = document.getElementById('editUserVodMask')?.value || 'default';
    const adminNote = document.getElementById('editUserNote').value.trim();
    const res = await apiFetch('/api/admin/user/update', { method: 'POST', body: JSON.stringify({ id: userId, isBanned, vodMaskMode, adminNote }) });
    const data = await res.json();
    if (!res.ok) { showAdminToast(data.error || '保存失败', 'error', 3000); return; }
    showAdminToast(data.message || '用户状态与备注已保存！', 'ok', 2600);
    loadUsers(document.getElementById('userSearch').value.trim());
  } catch (e) { showAdminToast('保存失败：网络错误', 'error', 3000); }
}

async function resetUserToken(userId) {
  if (!confirm('确认重置该用户的专属 Token？重置后对方旧的订阅链接会立即失效！')) return;
  const res = await apiFetch('/api/admin/user/reset-token', { method: 'POST', body: JSON.stringify({ id: userId }) });
  const data = await res.json();
  alert(data.message || data.error);
  openUserDetail(userId);
}

function openExtend(email) {
  extendTargetEmail = email;
  document.getElementById('extendEmail').textContent = '用户：' + email;
  document.getElementById('extendVodDays').value = 0;
  document.getElementById('extendLiveDays').value = 0;
  document.getElementById('extendMsg').textContent = '';
  document.getElementById('extendModal').classList.remove('hidden');
}

async function doExtend() {
  const vodDays = Number(document.getElementById('extendVodDays').value) || 0;
  const liveDays = Number(document.getElementById('extendLiveDays').value) || 0;
  const msg = document.getElementById('extendMsg');
  msg.textContent = '';
  msg.className = 'msg';
  if (vodDays <= 0 && liveDays <= 0) { msg.textContent = '请至少填写一个天数'; msg.classList.add('error'); return; }

  const res = await apiFetch('/api/admin/user/extend', {
    method: 'POST',
    body: JSON.stringify({ email: extendTargetEmail, vodDays, liveDays })
  });
  const data = await res.json();
  if (!res.ok) { msg.textContent = data.error || '操作失败'; msg.classList.add('error'); return; }
  msg.textContent = data.message || '成功';
  msg.classList.add('ok');
  setTimeout(() => {
    document.getElementById('extendModal').classList.add('hidden');
    loadUsers(document.getElementById('userSearch').value.trim());
    loadStats();
  }, 700);
}

// ================= 3. 客服工单管理 =================
async function loadTickets() {
  try {
    let path = '/api/admin/tickets';
    if (currentTicketStatus) path += '?status=' + currentTicketStatus;
    const res = await apiFetch(path);
    const data = await res.json();
    const tbody = document.getElementById('ticketsBody');
    const selAll = document.getElementById('adminTicketSelectAll');
    if (selAll) selAll.checked = false;
    if (!data.tickets || data.tickets.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:#94a3b8;">暂无工单</td></tr>';
      return;
    }
    const stText = { open: '待回复', replied: '已回复', closed: '已关闭' };
    tbody.innerHTML = data.tickets.map(t => `<tr>
      <td><input type="checkbox" class="admin-tk-cb" value="${escapeHtml(t.ticket_no)}" style="width:auto;margin:0;"></td>
      <td><code style="font-size:0.78rem;margin:0;padding:2px 6px;">${escapeHtml(t.ticket_no)}</code></td>
      <td>${escapeHtml(t.email)}</td>
      <td>${escapeHtml(t.category)}</td>
      <td style="max-width:240px;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(t.subject)}</td>
      <td class="status-${t.status}">${stText[t.status] || t.status}</td>
      <td>${formatTime(t.created_at)}</td>
      <td>
        <div class="action-btns">
          <button class="btn-sm btn-extend" onclick='openReplyTicket(${JSON.stringify(t).replace(/'/g, "&#39;")})'>查看/回复</button>
          <button class="btn-sm btn-reject" onclick="adminDeleteTicket('${escapeHtml(t.ticket_no)}')">删除</button>
        </div>
      </td>
    </tr>`).join('');
  } catch (e) {}
}

function openReplyTicket(ticket) {
  currentReplyTicketNo = ticket.ticket_no;
  document.getElementById('ticketDetailInfo').innerHTML = `
    <b>工单号</b><span>${escapeHtml(ticket.ticket_no)}</span>
    <b>提交用户</b><span>${escapeHtml(ticket.email)}</span>
    <b>分类 / 标题</b><span>[${escapeHtml(ticket.category)}] ${escapeHtml(ticket.subject)}</span>
    <b>用户描述</b><span style="white-space:pre-wrap;">${escapeHtml(ticket.content)}</span>
  `;
  document.getElementById('adminReplyText').value = ticket.admin_reply || '';
  document.getElementById('adminTicketStatus').value = ticket.status === 'closed' ? 'closed' : 'replied';
  document.getElementById('replyMsg').textContent = '';
  document.getElementById('replyTicketModal').classList.remove('hidden');
}

async function doReplyTicket() {
  const reply = document.getElementById('adminReplyText').value.trim();
  const status = document.getElementById('adminTicketStatus').value;
  const msg = document.getElementById('replyMsg');
  msg.textContent = '';
  msg.className = 'msg';
  if (!reply && status === 'replied') { msg.textContent = '请输入回复内容'; msg.classList.add('error'); return; }

  const res = await apiFetch('/api/admin/ticket/reply', {
    method: 'POST',
    body: JSON.stringify({ ticketNo: currentReplyTicketNo, reply, status })
  });
  const data = await res.json();
  if (!res.ok) { msg.textContent = data.error || '提交失败'; msg.classList.add('error'); return; }
  msg.textContent = data.message || '回复成功';
  msg.classList.add('ok');
  setTimeout(() => {
    document.getElementById('replyTicketModal').classList.add('hidden');
    loadTickets();
    loadStats();
  }, 600);
}

// ================= 4. 优惠码管理 =================
async function loadCoupons() {
  try {
    const res = await apiFetch('/api/admin/coupons');
    const data = await res.json();
    const tbody = document.getElementById('couponsBody');
    if (!data.coupons || data.coupons.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;color:#94a3b8;">暂无优惠码，点击右上角创建</td></tr>';
      return;
    }
    const scopeMap = { all: '全部套餐', combo: '仅点播直播', vod: '仅点播', live: '仅直播' };
    tbody.innerHTML = data.coupons.map(c => {
      const desc = c.type === 'fixed' ? `立减 ¥${c.value}` : `${(c.value / 10).toFixed(1)} 折`;
      const limit = c.max_uses > 0 ? `${c.used_count} / ${c.max_uses}` : `${c.used_count} / 不限`;
      const exp = c.expires_at > 0 ? formatDate(c.expires_at) : '长期有效';
      const st = c.enabled ? '<span class="status-approved">启用中</span>' : '<span class="status-rejected">已停用</span>';
      return `<tr>
        <td><code style="margin:0;padding:2px 6px;">${escapeHtml(c.code)}</code></td>
        <td><b>${desc}</b>${c.min_amount > 0 ? ` (满¥${c.min_amount})` : ''}</td>
        <td>${scopeMap[c.plan_scope] || c.plan_scope}</td>
        <td>${limit}</td>
        <td>${exp}</td>
        <td>${st}</td>
        <td>${escapeHtml(c.note || '-')}</td>
        <td>
          <div class="action-btns">
            <button class="btn-sm btn-extend" onclick="toggleCoupon(${c.id}, ${c.enabled ? 0 : 1})">${c.enabled ? '停用' : '启用'}</button>
            <button class="btn-sm btn-reject" onclick="deleteCoupon(${c.id})">删除</button>
          </div>
        </td>
      </tr>`;
    }).join('');
  } catch (e) {}
}

async function doCreateCoupon() {
  const msg = document.getElementById('couponCreateMsg');
  msg.textContent = '';
  msg.className = 'msg';
  const payload = {
    code: document.getElementById('cpCode').value.trim().toUpperCase(),
    type: document.getElementById('cpType').value,
    value: Number(document.getElementById('cpValue').value),
    planScope: document.getElementById('cpScope').value,
    minAmount: Number(document.getElementById('cpMin').value) || 0,
    maxUses: Number(document.getElementById('cpMaxUses').value) || 0,
    expireDays: Number(document.getElementById('cpExpireDays').value) || 0,
    note: document.getElementById('cpNote').value.trim()
  };

  const res = await apiFetch('/api/admin/coupon/create', { method: 'POST', body: JSON.stringify(payload) });
  const data = await res.json();
  if (!res.ok) { msg.textContent = data.error || '创建失败'; msg.classList.add('error'); return; }
  msg.textContent = data.message || '创建成功';
  msg.classList.add('ok');
  setTimeout(() => {
    document.getElementById('createCouponModal').classList.add('hidden');
    loadCoupons();
  }, 600);
}

async function toggleCoupon(id, enabled) {
  await apiFetch('/api/admin/coupon/toggle', { method: 'POST', body: JSON.stringify({ id, enabled: Boolean(enabled) }) });
  loadCoupons();
}

async function deleteCoupon(id) {
  if (!confirm('确认删除此优惠码？')) return;
  await apiFetch('/api/admin/coupon/delete', { method: 'POST', body: JSON.stringify({ id }) });
  loadCoupons();
}

// ================= 5. 一键触发采集工作流 =================
async function doTriggerWorkflow() {
  const msg = document.getElementById('wfMsg');
  msg.textContent = '正在请求 GitHub Actions...';
  msg.className = 'msg';
  const payload = {
    collect_threshold: document.getElementById('wfCollectThreshold').value,
    resume_checkpoint: document.getElementById('wfResume').value,
    search_pages: document.getElementById('wfPages').value
  };
  const res = await apiFetch('/api/admin/trigger-workflow', { method: 'POST', body: JSON.stringify(payload) });
  const data = await res.json();
  if (!res.ok) { msg.textContent = data.error || '触发失败'; msg.classList.add('error'); return; }
  msg.textContent = data.message || '触发成功！';
  msg.classList.add('ok');
}

function formatDate(ts) {
  if (!ts || ts <= 0) return '未开通';
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatTime(ts) {
  if (!ts) return '-';
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatFullTime(ts) {
  if (!ts) return '-';
  const d = new Date(ts);
  return `${formatDate(ts)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, s => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[s]));
}

async function saveUserExactExpire(userId) {
  const vodStr = document.getElementById('editVodDate').value;
  const liveStr = document.getElementById('editLiveDate').value;
  const payload = { id: userId };
  if (vodStr) payload.vodExpireAt = new Date(vodStr + 'T23:59:59+08:00').getTime();
  if (liveStr) payload.liveExpireAt = new Date(liveStr + 'T23:59:59+08:00').getTime();
  const res = await apiFetch('/api/admin/user/set-expire', { method: 'POST', body: JSON.stringify(payload) });
  const data = await res.json();
  alert(data.message || data.error);
  openUserDetail(userId);
  loadUsers(document.getElementById('userSearch').value.trim());
}

let channelCfgState = null;

async function loadChannelConfig() {
  try {
    const res = await apiFetch('/api/admin/channel-config');
    const data = await res.json();
    if (!data.ok) return;
    channelCfgState = data.config;
    if (!channelCfgState.live_groups) channelCfgState.live_groups = {};
    if (!channelCfgState.test_config) channelCfgState.test_config = { mode: 'auto_top', top_cctv: 3, top_satellite: 5, max_per_channel: 5 };
    if (!channelCfgState.test_config.groups) channelCfgState.test_config.groups = {};
    for (const g of Object.keys(channelCfgState.live_groups)) {
      channelCfgState.live_groups[g] = sortLiveGroupChannels(g, channelCfgState.live_groups[g]);
    }
    syncTestGroupsOrderFromLive();
    renderLiveGroupsEditor();
    renderTestGroupsEditor();
  } catch (e) {}
}

function renderLiveGroupsEditor() {
  if (!channelCfgState) return;
  const groups = channelCfgState.live_groups;
  const totalG = Object.keys(groups).length;
  const totalC = Object.values(groups).reduce((acc, arr) => acc + arr.length, 0);
  document.getElementById('liveCfgSummary').textContent = `当前共 ${totalG} 个分类，${totalC} 个采集频道`;
  document.getElementById('liveGroupsContainer').innerHTML = renderGroupCardsHtml(groups, 'live');
}

function renderTestGroupsEditor() {
  if (!channelCfgState) return;
  const tc = channelCfgState.test_config || {};
  const topCctv = tc.top_cctv ?? 3;
  const topSat = tc.top_satellite ?? 5;
  const maxN = tc.max_per_channel ?? 5;
  const elCctv = document.getElementById('testTopCctv');
  const elSat = document.getElementById('testTopSatellite');
  const elMax = document.getElementById('testMaxPerCh');
  if (elCctv) elCctv.value = topCctv;
  if (elSat) elSat.value = topSat;
  if (elMax) elMax.value = maxN;
  const sumEl = document.getElementById('testCfgSummary');
  if (sumEl) {
    sumEl.textContent = `当前规则：央视频道自动取源数最多的前 ${topCctv} 台 + 卫视频道取前 ${topSat} 台，每频道保留前 ${maxN} 条最流畅直播源（自动跳过 0 源频道）。`;
  }
}


// 标准 CCTV-1~17 固定顺序 & 32 省级卫视 CVB 收视率标准顺序（含深圳卫视）
const STD_CCTV_ORDER = [
  'CCTV-1 综合', 'CCTV-2 财经', 'CCTV-3 综艺', 'CCTV-4 中文国际',
  'CCTV-5 体育', 'CCTV-6 电影', 'CCTV-7 国防军事', 'CCTV-8 电视剧',
  'CCTV-9 纪录', 'CCTV-10 科教', 'CCTV-11 戏曲', 'CCTV-12 社会与法',
  'CCTV-13 新闻', 'CCTV-14 少儿', 'CCTV-15 音乐', 'CCTV-16 奥林匹克',
  'CCTV-17 农业农村'
];

const STD_SATELLITE_ORDER = [
  '湖南卫视', '浙江卫视', '东方卫视', '江苏卫视', '北京卫视',
  '山东卫视', '广东卫视', '安徽卫视', '深圳卫视', '辽宁卫视',
  '湖北卫视', '天津卫视', '四川卫视', '河南卫视',
  '黑龙江卫视', '江西卫视', '东南卫视', '河北卫视', '重庆卫视',
  '贵州卫视', '广西卫视', '吉林卫视', '云南卫视', '陕西卫视',
  '山西卫视', '内蒙古卫视', '海南卫视', '甘肃卫视', '青海卫视',
  '宁夏卫视', '新疆卫视', '西藏卫视'
];

function getCctvFixedNum(name) {
  const m = String(name || '').match(/^CCTV[-\s]?0?(\d{1,2})(?!\d|\+|K)/i);
  if (!m) return -1;
  const n = Number(m[1]);
  return (n >= 1 && n <= 17) ? n : -1;
}

function getSatRatingIdx(name) {
  const clean = String(name || '').trim();
  const idx = STD_SATELLITE_ORDER.indexOf(clean);
  if (idx >= 0) return idx;
  return STD_SATELLITE_ORDER.findIndex(s => clean.includes(s.replace('卫视', '')) && clean.includes('卫视'));
}

function isFixedOrderChannel(gName, chName) {
  if (gName === '央视频道') return getCctvFixedNum(chName) >= 1;
  if (gName === '卫视频道') return getSatRatingIdx(chName) >= 0;
  return false;
}

function sortLiveGroupChannels(gName, list) {
  const arr = [...new Set((list || []).map(x => String(x || '').trim()).filter(Boolean))];
  if (gName === '央视频道') {
    const fixed = arr.filter(c => getCctvFixedNum(c) >= 1).sort((a, b) => getCctvFixedNum(a) - getCctvFixedNum(b));
    const extras = arr.filter(c => getCctvFixedNum(c) < 1);
    return [...fixed, ...extras];
  }
  if (gName === '卫视频道') {
    const fixed = arr.filter(c => getSatRatingIdx(c) >= 0).sort((a, b) => getSatRatingIdx(a) - getSatRatingIdx(b));
    const extras = arr.filter(c => getSatRatingIdx(c) < 0);
    return [...fixed, ...extras];
  }
  return arr;
}

function syncTestGroupsOrderFromLive() {
  if (!channelCfgState?.test_config?.groups) return;
  const liveGroups = channelCfgState.live_groups || {};
  const allLiveFlat = Object.values(liveGroups).flat();
  for (const [gName, chList] of Object.entries(channelCfgState.test_config.groups)) {
    const refOrder = Array.isArray(liveGroups[gName]) ? liveGroups[gName] : allLiveFlat;
    const rankMap = new Map(refOrder.map((c, i) => [c, i]));
    channelCfgState.test_config.groups[gName] = [...new Set(chList)].sort((a, b) => {
      const ia = rankMap.has(a) ? rankMap.get(a) : 99999;
      const ib = rankMap.has(b) ? rankMap.get(b) : 99999;
      return ia - ib;
    });
  }
}

let dragState = null;
function onChipDragStart(e, gIdx, cIdx) {
  dragState = { gIdx, cIdx };
  e.currentTarget.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move';
}
function onChipDragEnd(e) {
  e.currentTarget.classList.remove('dragging');
  document.querySelectorAll('.ch-chip.drag-over').forEach(el => el.classList.remove('drag-over'));
  dragState = null;
}
function onChipDragOver(e, gIdx, cIdx) {
  if (!dragState || dragState.gIdx !== gIdx || dragState.cIdx === cIdx) return;
  const gName = Object.keys(channelCfgState.live_groups)[gIdx];
  const chName = channelCfgState.live_groups[gName][cIdx];
  if (isFixedOrderChannel(gName, chName)) return;
  e.preventDefault();
  e.currentTarget.classList.add('drag-over');
}
function onChipDragLeave(e) {
  e.currentTarget.classList.remove('drag-over');
}
function onChipDrop(e, gIdx, targetIdx) {
  e.preventDefault();
  e.currentTarget.classList.remove('drag-over');
  if (!dragState || dragState.gIdx !== gIdx || dragState.cIdx === targetIdx) return;
  const gName = Object.keys(channelCfgState.live_groups)[gIdx];
  const list = channelCfgState.live_groups[gName];
  if (isFixedOrderChannel(gName, list[targetIdx])) return;
  const [moved] = list.splice(dragState.cIdx, 1);
  list.splice(targetIdx, 0, moved);
  channelCfgState.live_groups[gName] = sortLiveGroupChannels(gName, list);
  syncTestGroupsOrderFromLive();
  renderLiveGroupsEditor();
  renderTestGroupsEditor();
}

let openTestPickerGroups = new Set();

function renderGroupCardsHtml(groupsObj, mode) {
  const entries = Object.entries(groupsObj);
  if (entries.length === 0) return '<p class="muted">暂无频道分类，请点击右上角新增分类。</p>';
  return entries.map(([gName, chList], gIdx) => {
    const chips = chList.map((ch, cIdx) => {
      const canDrag = (mode === 'live') && !isFixedOrderChannel(gName, ch);
      if (canDrag) {
        return `<span class="ch-chip draggable" draggable="true" title="按住拖动可自由排序"
          ondragstart="onChipDragStart(event, ${gIdx}, ${cIdx})"
          ondragend="onChipDragEnd(event)"
          ondragover="onChipDragOver(event, ${gIdx}, ${cIdx})"
          ondragleave="onChipDragLeave(event)"
          ondrop="onChipDrop(event, ${gIdx}, ${cIdx})"><span class="drag-handle">⋮⋮</span>${escapeHtml(ch)} <button type="button" title="删除频道" onclick="removeChannelItem('${mode}', ${gIdx}, ${cIdx})">×</button></span>`;
      }
      return `<span class="ch-chip">${escapeHtml(ch)} <button type="button" title="删除频道" onclick="removeChannelItem('${mode}', ${gIdx}, ${cIdx})">×</button></span>`;
    }).join('');

    if (mode === 'test') {
      const liveGroups = channelCfgState?.live_groups || {};
      const sameGroupPool = Array.isArray(liveGroups[gName]) ? liveGroups[gName] : Object.values(liveGroups).flat();
      const remaining = [...new Set(sameGroupPool)].filter(ch => !chList.includes(ch));
      const isOpen = openTestPickerGroups.has(gName);
      const pickerHtml = isOpen ? `
        <div class="test-picker-panel">
          <div class="test-picker-head">
            <span>从标准 live.txt「${escapeHtml(gName)}」中点击 <b>+</b> 添加（剩余可选 ${remaining.length} 个）：</span>
            <button type="button" class="btn-sm btn-detail" onclick="toggleTestPicker(${gIdx})">收起</button>
          </div>
          <div class="chip-list" style="margin-bottom:0;">
            ${remaining.length > 0
              ? remaining.map(ch => `<button type="button" class="ch-chip-cand" onclick="pickChannelIntoTest(${gIdx}, '${escapeHtml(ch).replace(/'/g, "\'")}')">${escapeHtml(ch)} <span class="plus-sign">+</span></button>`).join('')
              : '<span class="muted">该分类下标准 live.txt 的全部频道均已添加完毕</span>'}
          </div>
        </div>
      ` : '';

      return `
        <div class="cfg-group-card">
          <div class="cfg-group-head">
            <div><b>${escapeHtml(gName)}</b><span class="muted" style="margin-left:8px;font-size:0.82rem;">(${chList.length} 个频道)</span></div>
            <div class="action-btns">
              <button type="button" class="btn-sm btn-detail" onclick="renameConfigGroup('${mode}', ${gIdx})">重命名分类</button>
              <button type="button" class="btn-sm btn-reject" onclick="deleteConfigGroup('${mode}', ${gIdx})">删除分类</button>
            </div>
          </div>
          <div class="chip-list" style="margin-bottom:0;">
            ${chips}
            <button type="button" class="ch-chip-add-trigger" onclick="toggleTestPicker(${gIdx})">${isOpen ? '收起候选' : '+ 添加频道'}</button>
          </div>
          ${pickerHtml}
        </div>
      `;
    }

    return `
      <div class="cfg-group-card">
        <div class="cfg-group-head">
          <div><b>${escapeHtml(gName)}</b><span class="muted" style="margin-left:8px;font-size:0.82rem;">(${chList.length} 个频道)</span></div>
          <div class="action-btns">
            <button type="button" class="btn-sm btn-detail" onclick="renameConfigGroup('${mode}', ${gIdx})">重命名分类</button>
            <button type="button" class="btn-sm btn-reject" onclick="deleteConfigGroup('${mode}', ${gIdx})">删除分类</button>
          </div>
        </div>
        <div class="chip-list">${chips || '<span class="muted">该分类下暂无频道</span>'}</div>
        <div class="add-ch-row">
          <input id="addCh_${mode}_${gIdx}" type="text" placeholder="输入频道名称（支持用逗号分隔一次添加多个，如：凤凰中文, 翡翠台）">
          <button type="button" class="btn-sm btn-approve" onclick="addChannelItems('${mode}', ${gIdx})">+ 添加频道</button>
        </div>
      </div>
    `;
  }).join('');
}

function toggleTestPicker(gIdx) {
  const keys = Object.keys(channelCfgState?.test_config?.groups || {});
  const gName = keys[gIdx];
  if (!gName) return;
  if (openTestPickerGroups.has(gName)) openTestPickerGroups.delete(gName);
  else openTestPickerGroups.add(gName);
  renderTestGroupsEditor();
}

function pickChannelIntoTest(gIdx, chName) {
  const obj = channelCfgState?.test_config?.groups || {};
  const gName = Object.keys(obj)[gIdx];
  if (!gName || !Array.isArray(obj[gName])) return;
  if (!obj[gName].includes(chName)) obj[gName].push(chName);
  syncTestGroupsOrderFromLive();
  renderTestGroupsEditor();
}

function getTargetGroupsObj(mode) {
  return mode === 'live' ? channelCfgState.live_groups : channelCfgState.test_config.groups;
}

function rerenderMode(mode) {
  if (mode === 'live') renderLiveGroupsEditor();
  else renderTestGroupsEditor();
}

function addConfigGroup(mode) {
  if (!channelCfgState) return;
  const name = prompt('请输入新频道分类名称（例如：地方频道 / 港澳台 / 轮播影视）：');
  if (!name || !name.trim()) return;
  const clean = name.trim();
  const obj = getTargetGroupsObj(mode);
  if (obj[clean]) { alert('该分类已存在'); return; }
  obj[clean] = [];
  rerenderMode(mode);
}

function renameConfigGroup(mode, gIdx) {
  const obj = getTargetGroupsObj(mode);
  const keys = Object.keys(obj);
  const oldName = keys[gIdx];
  const newName = prompt('请输入新的分类名称：', oldName);
  if (!newName || !newName.trim() || newName.trim() === oldName) return;
  const clean = newName.trim();
  if (obj[clean]) { alert('目标分类名称已存在'); return; }
  const rebuilt = {};
  for (const k of keys) rebuilt[k === oldName ? clean : k] = obj[k];
  if (mode === 'live') channelCfgState.live_groups = rebuilt;
  else channelCfgState.test_config.groups = rebuilt;
  rerenderMode(mode);
}

function deleteConfigGroup(mode, gIdx) {
  const obj = getTargetGroupsObj(mode);
  const name = Object.keys(obj)[gIdx];
  if (!confirm(`确认删除分类「${name}」及其下全部频道？`)) return;
  delete obj[name];
  rerenderMode(mode);
}

function addChannelItems(mode, gIdx) {
  const input = document.getElementById(`addCh_${mode}_${gIdx}`);
  const raw = (input?.value || '').trim();
  if (!raw) return;
  const obj = getTargetGroupsObj(mode);
  const gName = Object.keys(obj)[gIdx];
  const items = raw.split(/[,，\n]+/).map(s => s.trim()).filter(Boolean);
  for (const ch of items) {
    if (!obj[gName].includes(ch)) obj[gName].push(ch);
  }
  if (mode === 'live') {
    obj[gName] = sortLiveGroupChannels(gName, obj[gName]);
    syncTestGroupsOrderFromLive();
    renderTestGroupsEditor();
  }
  input.value = '';
  rerenderMode(mode);
}

function removeChannelItem(mode, gIdx, cIdx) {
  const obj = getTargetGroupsObj(mode);
  const gName = Object.keys(obj)[gIdx];
  obj[gName].splice(cIdx, 1);
  if (mode === 'test') syncTestGroupsOrderFromLive();
  rerenderMode(mode);
}

async function saveChannelConfig(msgElId) {
  if (!channelCfgState) return;
  for (const g of Object.keys(channelCfgState.live_groups || {})) {
    channelCfgState.live_groups[g] = sortLiveGroupChannels(g, channelCfgState.live_groups[g]);
  }
  channelCfgState.test_config = {
    mode: 'auto_top',
    top_cctv: Math.max(0, Math.min(Number(document.getElementById('testTopCctv')?.value ?? 3), 30)),
    top_satellite: Math.max(0, Math.min(Number(document.getElementById('testTopSatellite')?.value ?? 5), 40)),
    max_per_channel: Math.max(1, Math.min(Number(document.getElementById('testMaxPerCh')?.value || 5), 50))
  };

  const msg = document.getElementById(msgElId);
  msg.textContent = '正在保存至 Cloudflare KV...';
  msg.className = 'msg';
  try {
    const res = await apiFetch('/api/admin/channel-config', {
      method: 'POST',
      body: JSON.stringify(channelCfgState)
    });
    const data = await res.json();
    if (!res.ok) { msg.textContent = data.error || '保存失败'; msg.classList.add('error'); showAdminToast(data.error || '保存失败', 'error', 3200); return; }
    msg.textContent = data.message || '保存成功！';
    msg.classList.add('ok');
    showAdminToast(data.message || '保存成功！', 'ok', 2800);
  } catch (e) {
    msg.textContent = '网络错误';
    msg.classList.add('error');
    showAdminToast('保存失败：网络错误，请重试', 'error', 3000);
  }
}

async function previewTestTxt() {
  const test_config = {
    mode: 'auto_top',
    top_cctv: Math.max(0, Math.min(Number(document.getElementById('testTopCctv')?.value ?? 3), 30)),
    top_satellite: Math.max(0, Math.min(Number(document.getElementById('testTopSatellite')?.value ?? 5), 40)),
    max_per_channel: Math.max(1, Math.min(Number(document.getElementById('testMaxPerCh')?.value || 5), 50))
  };
  if (channelCfgState) channelCfgState.test_config = test_config;
  renderTestGroupsEditor();
  const wrap = document.getElementById('testPreviewWrap');
  const box = document.getElementById('testPreviewBox');
  const meta = document.getElementById('testPreviewMeta');
  const chipsWrap = document.getElementById('testSelectedChipsWrap');
  const chipsBox = document.getElementById('testSelectedChips');
  wrap.classList.remove('hidden');
  box.textContent = '正在从 Cloudflare KV 读取当前 live.txt 并按源数降序动态选台...';
  try {
    const res = await apiFetch('/api/admin/test-txt/preview', {
      method: 'POST',
      body: JSON.stringify({ test_config })
    });
    const data = await res.json();
    if (!res.ok) { box.textContent = '❌ ' + (data.error || '预览失败'); return; }
    meta.textContent = `自动选中：${data.matchedChannels} 台（央视前 ${data.topCctv} + 卫视前 ${data.topSat}）| 共 ${data.totalStreams} 条源（每台最多前 ${data.maxN} 条）`;
    box.textContent = data.text;
    if (chipsWrap && chipsBox && Array.isArray(data.selectedSummary) && data.selectedSummary.length > 0) {
      chipsWrap.classList.remove('hidden');
      chipsBox.innerHTML = data.selectedSummary.map(it =>
        `<span class="ch-chip">${escapeHtml(it.channel)} <span class="muted">(${it.totalCount}源→留${it.keptCount})</span></span>`
      ).join('');
    }
  } catch (e) {
    box.textContent = '预览请求失败';
  }
}

// ================= 7. 站点与客户端下载设置 =================
let apkDownloadsState = [];
let tutorialStepsState = [];

async function loadSiteSettings() {
  try {
    const res = await apiFetch('/api/admin/site-settings');
    const data = await res.json();
    if (!data.ok || !data.settings) return;
    const s = data.settings;
    document.getElementById('setTrialDays').value = s.trial_days ?? 10;
    document.getElementById('setTokenChangeDays').value = s.token_change_days ?? 90;
    document.getElementById('setSiteIconUrl').value = s.site_icon_url || '';
    const wq = document.getElementById('setWechatQrUrl'); if (wq) wq.value = s.wechat_qr_url || '';
    const aq = document.getElementById('setAlipayQrUrl'); if (aq) aq.value = s.alipay_qr_url || '';
    const apl = document.getElementById('setAlipayPayLink'); if (apl) apl.value = s.alipay_pay_link || '';
    const se = document.getElementById('setSurveyEnabled'); if (se) se.value = s.survey_enabled === false ? 'false' : 'true';
    const srd = document.getElementById('setSurveyRewardDays'); if (srd) srd.value = s.survey_reward_days ?? 5;
    const gbe = document.getElementById('setGroupbuyEnabled'); if (gbe) gbe.value = s.groupbuy_enabled === false ? 'false' : 'true';
    const gbs = document.getElementById('setGroupbuySize'); if (gbs) gbs.value = s.groupbuy_size ?? 5;
    const gbrt = document.getElementById('setGroupbuyRewardType'); if (gbrt) gbrt.value = s.groupbuy_reward_type || 'days_pct';
    const gbdp = document.getElementById('setGroupbuyDiscountPercent'); if (gbdp) gbdp.value = s.groupbuy_discount_percent ?? 85;
    const gbb = document.getElementById('setGroupbuyBonusPercent'); if (gbb) gbb.value = s.groupbuy_bonus_percent ?? 15;
    const gbl = document.getElementById('setGroupbuyLeaderBonusPercent'); if (gbl) gbl.value = s.groupbuy_leader_bonus_percent ?? 100;
    toggleGroupbuyRewardFields();
    updateAdminIconPreview();
    updateAdminQrPreviews();
    if (s.site_icon_url && /^https?:\/\//i.test(s.site_icon_url)) {
      ['siteFavicon', 'siteShortcutIcon', 'siteAppleIcon'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.href = s.site_icon_url;
      });
    }
    document.getElementById('setDownloadNote').value = s.download_note || '';
    document.getElementById('setTutorialVideoUrl').value = s.tutorial_video_url || '';
    document.getElementById('setTutorialVideoDesc').value = s.tutorial_video_desc || '';
    document.getElementById('setAnnouncementEnabled').value = s.announcement_enabled ? 'true' : 'false';
    document.getElementById('setAnnouncementText').value = s.announcement_text || '';
    const invPctInp = document.getElementById('setInviteRewardPercent');
    if (invPctInp) invPctInp.value = s.invite_reward_percent ?? 10;
    const rcDaysInp = document.getElementById('setRecycleRetentionDays');
    if (rcDaysInp) rcDaysInp.value = s.recycle_retention_days ?? 30;
    const ipLimInp = document.getElementById('setIpLimit24h');
    if (ipLimInp) ipLimInp.value = s.ip_limit_24h ?? 6;
    const ipBanInp = document.getElementById('setIpBanDays');
    if (ipBanInp) ipBanInp.value = s.ip_ban_days ?? 3;
    if (s.site_icon_url) applyAdminBrandIcon(s.site_icon_url);
    document.getElementById('setVodHotCount').value = s.vod_hot_count ?? 10;
    const wfoEl = document.getElementById('setVodWebFreeOpen');
    if (wfoEl) wfoEl.value = s.vod_web_free_open === false ? 'false' : 'true';
    document.getElementById('setVodPreviewMinutes').value = s.vod_preview_minutes ?? 30;
    document.getElementById('setVodDailyFreeLimit').value = s.vod_daily_free_limit ?? 8;
    const hlInp = document.getElementById('setVodHistoryLimit');
    if (hlInp) hlInp.value = s.vod_history_limit ?? 10;
    const wlMaxInp = document.getElementById('setWebLiveMaxChannels');
    if (wlMaxInp) wlMaxInp.value = s.web_live_max_channels ?? 5;
    const btEn = document.getElementById('setBarterEnabled');
    if (btEn) btEn.value = s.barter_enabled === false ? 'false' : 'true';
    const btTi = document.getElementById('setBarterTitle');
    if (btTi) btTi.value = s.barter_title || '不想花钱？用闲置好物/技能「以物换会员」';
    const btDe = document.getElementById('setBarterDesc');
    if (btDe) btDe.value = s.barter_desc || '支持同城面交、轻小特产、闲置好物或剪辑/设计等技能置换电视 TVBox 会员，还能同步上镜分享！';
    document.getElementById('setOnsiteEnabled').value = s.onsite_enabled === false ? 'false' : 'true';
    document.getElementById('setOnsitePrice').value = s.onsite_price ?? 99;
    document.getElementById('setOnsiteTitle').value = s.onsite_title || '赣州市城区专属 · 上门安装调试服务';
    document.getElementById('setOnsiteDesc').value = s.onsite_desc || '上门费 99 元，包含电视/盒子现场安装 TVBox + 家庭宽带调优 + 赠送全年点播直播会员！';
    const skIntro = document.getElementById('setVodDefaultSkipIntro');
    if (skIntro) skIntro.value = s.vod_default_skip_intro || '02:10';
    const skOutro = document.getElementById('setVodDefaultSkipOutro');
    if (skOutro) skOutro.value = s.vod_default_skip_outro || '02:30';
    const prEn = document.getElementById('setPhoneRegisterEnabled');
    if (prEn) prEn.value = s.phone_register_enabled === false ? 'false' : 'true';
    const prMode = document.getElementById('setPhoneRegisterApprovalMode');
    if (prMode) prMode.value = s.phone_register_approval_mode || 'pending_approve';
    const prWho = document.getElementById('setPhoneRegisterRequireWho');
    if (prWho) prWho.value = s.phone_register_require_who === false ? 'false' : 'true';
    const prSt = document.getElementById('setPhoneRegisterStartTime');
    if (prSt) prSt.value = s.phone_register_start_time || '';
    const prDl = document.getElementById('setPhoneRegisterDeadline');
    if (prDl) prDl.value = s.phone_register_deadline || '';
    const prPh = document.getElementById('setPhoneRegisterWhoPlaceholder');
    if (prPh) prPh.value = s.phone_register_who_placeholder || '如：表哥张三 / 同事小李';
    const prGift = document.getElementById('setPhoneRegisterGiftOptions');
    if (prGift) prGift.value = s.phone_register_gift_options || '30,90,180,365,1825';
    apkDownloadsState = Array.isArray(s.apk_downloads) ? s.apk_downloads : [];
    renderApkDownloadsEditor();
    tutorialStepsState = Array.isArray(s.tutorial_steps) ? s.tutorial_steps : [];
    renderTutorialStepsEditor();
  } catch (e) {}
}

function renderApkDownloadsEditor() {
  const box = document.getElementById('apkDownloadsEditor');
  if (!box) return;
  if (apkDownloadsState.length === 0) {
    box.innerHTML = '<p class="muted">暂无 APK 版本，点击右上角「+ 新增 APK 版本」添加。</p>';
    return;
  }
  box.innerHTML = apkDownloadsState.map((a, idx) => `
    <div class="pricing-row-card" style="background:#131a2a;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
        <b>版本 #${idx + 1}</b>
        <button type="button" class="btn-sm btn-reject" onclick="removeApkVersionRow(${idx})">删除</button>
      </div>
      <div class="pricing-grid-4">
        <label>版本名称<input type="text" value="${escapeHtml(a.name || '')}" onchange="updateApkField(${idx}, 'name', this.value)"></label>
        <label>角标标签<input type="text" value="${escapeHtml(a.tag || '')}" placeholder="如：推荐 / 安卓4.x" onchange="updateApkField(${idx}, 'tag', this.value)"></label>
        <label style="grid-column:span 2;">下载地址 URL（网盘/直链）<input type="url" value="${escapeHtml(a.url || '')}" placeholder="https://..." onchange="updateApkField(${idx}, 'url', this.value)"></label>
      </div>
      <label style="margin-top:6px;font-size:0.78rem;">适用设备/系统说明
        <input type="text" value="${escapeHtml(a.desc || '')}" style="padding:7px 9px;font-size:0.84rem;margin-top:4px;" onchange="updateApkField(${idx}, 'desc', this.value)">
      </label>
    </div>
  `).join('');
}

function updateApkField(idx, key, val) { if (apkDownloadsState[idx]) apkDownloadsState[idx][key] = val; }
function addApkVersionRow() {
  apkDownloadsState.push({ name: 'TVBox 新版本 (Android 5.0+)', tag: '备用版', desc: '安卓电视/盒子/手机/平板通用', url: '' });
  renderApkDownloadsEditor();
}
function removeApkVersionRow(idx) { apkDownloadsState.splice(idx, 1); renderApkDownloadsEditor(); }

function renderTutorialStepsEditor() {
  const box = document.getElementById('tutorialStepsEditor');
  if (!box) return;
  if (tutorialStepsState.length === 0) {
    box.innerHTML = '<p class="muted">暂无图文步骤，点击右上角「+ 新增图文步骤」添加图片地址与文字说明。</p>';
    return;
  }
  box.innerHTML = tutorialStepsState.map((st, idx) => `
    <div class="pricing-row-card" style="background:#131a2a;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:8px;flex-wrap:wrap;">
        <b>步骤 #${idx + 1}</b>
        <div class="action-btns">
          ${idx > 0 ? `<button type="button" class="btn-sm btn-detail" onclick="moveTutorialStep(${idx}, -1)">↑ 上移</button>` : ''}
          ${idx < tutorialStepsState.length - 1 ? `<button type="button" class="btn-sm btn-detail" onclick="moveTutorialStep(${idx}, 1)">↓ 下移</button>` : ''}
          <button type="button" class="btn-sm btn-reject" onclick="removeTutorialStepRow(${idx})">删除</button>
        </div>
      </div>
      <div class="form-grid-2">
        <label>步骤标题
          <input type="text" value="${escapeHtml(st.title || '')}" placeholder="如：第 ${idx + 1} 步：进入设置 → 配置地址" onchange="updateTutorialStepField(${idx}, 'title', this.value)">
        </label>
        <label>图片地址 URL（支持图床/R2/GitHub直链）
          <div style="display:flex;gap:8px;align-items:center;margin-top:5px;">
            <input type="url" style="margin-top:0;flex:1;" value="${escapeHtml(st.image || '')}" placeholder="https://.../step${idx + 1}.jpg" onchange="updateTutorialStepField(${idx}, 'image', this.value); renderTutorialStepsEditor();">
            ${st.image ? `<img src="${escapeHtml(st.image)}" alt="预览" style="width:48px;height:36px;border-radius:6px;object-fit:cover;border:1px solid var(--border-strong);background:#0b1120;">` : ''}
          </div>
        </label>
      </div>
      <label style="margin-top:6px;">文字说明
        <textarea rows="2" style="width:100%;margin-top:4px;padding:7px 9px;font-size:0.84rem;" placeholder="填写本步骤的详细操作说明..." onchange="updateTutorialStepField(${idx}, 'desc', this.value)">${escapeHtml(st.desc || '')}</textarea>
      </label>
    </div>
  `).join('');
}

function updateTutorialStepField(idx, key, val) { if (tutorialStepsState[idx]) tutorialStepsState[idx][key] = val; }
function addTutorialStepRow() {
  tutorialStepsState.push({ title: `第 ${tutorialStepsState.length + 1} 步：`, image: '', desc: '' });
  renderTutorialStepsEditor();
}
function removeTutorialStepRow(idx) { tutorialStepsState.splice(idx, 1); renderTutorialStepsEditor(); }
function moveTutorialStep(idx, delta) {
  const target = idx + delta;
  if (target < 0 || target >= tutorialStepsState.length) return;
  const tmp = tutorialStepsState[idx];
  tutorialStepsState[idx] = tutorialStepsState[target];
  tutorialStepsState[target] = tmp;
  renderTutorialStepsEditor();
}

async function saveSiteSettings() {
  const msg = document.getElementById('siteSettingsMsg');
  msg.textContent = '正在保存...';
  msg.className = 'msg';
  const payload = {
    trial_days: Number(document.getElementById('setTrialDays').value),
    token_change_days: Number(document.getElementById('setTokenChangeDays').value ?? 90),
    site_icon_url: document.getElementById('setSiteIconUrl').value.trim(),
    wechat_qr_url: (document.getElementById('setWechatQrUrl')?.value || '').trim(),
    alipay_qr_url: (document.getElementById('setAlipayQrUrl')?.value || '').trim(),
    alipay_pay_link: (document.getElementById('setAlipayPayLink')?.value || '').trim(),
    survey_enabled: document.getElementById('setSurveyEnabled') ? document.getElementById('setSurveyEnabled').value === 'true' : false,
    survey_reward_days: Number(document.getElementById('setSurveyRewardDays')?.value ?? 5),
    groupbuy_enabled: document.getElementById('setGroupbuyEnabled') ? document.getElementById('setGroupbuyEnabled').value === 'true' : false,
    groupbuy_size: Number(document.getElementById('setGroupbuySize')?.value ?? 5),
    groupbuy_reward_type: document.getElementById('setGroupbuyRewardType')?.value || 'days_pct',
    groupbuy_discount_percent: Number(document.getElementById('setGroupbuyDiscountPercent')?.value ?? 85),
    groupbuy_bonus_percent: Number(document.getElementById('setGroupbuyBonusPercent')?.value ?? 15),
    groupbuy_leader_bonus_percent: Number(document.getElementById('setGroupbuyLeaderBonusPercent')?.value ?? 100),
    apk_downloads: apkDownloadsState,
    download_note: document.getElementById('setDownloadNote').value.trim(),
    tutorial_video_url: (document.getElementById('setTutorialVideoUrl')?.value || '').trim(),
    tutorial_video_desc: (document.getElementById('setTutorialVideoDesc')?.value || '').trim(),
    tutorial_steps: tutorialStepsState,
    vod_default_skip_intro: (document.getElementById('setVodDefaultSkipIntro')?.value || '02:10').trim(),
    vod_default_skip_outro: (document.getElementById('setVodDefaultSkipOutro')?.value || '02:30').trim(),
    phone_register_enabled: document.getElementById('setPhoneRegisterEnabled') ? document.getElementById('setPhoneRegisterEnabled').value === 'true' : true,
    phone_register_approval_mode: document.getElementById('setPhoneRegisterApprovalMode')?.value || 'pending_approve',
    phone_register_require_who: document.getElementById('setPhoneRegisterRequireWho') ? document.getElementById('setPhoneRegisterRequireWho').value === 'true' : true,
    phone_register_start_time: (document.getElementById('setPhoneRegisterStartTime')?.value || '').trim(),
    phone_register_deadline: (document.getElementById('setPhoneRegisterDeadline')?.value || '').trim(),
    phone_register_who_placeholder: (document.getElementById('setPhoneRegisterWhoPlaceholder')?.value || '如：表哥张三 / 同事小李').trim(),
    phone_register_gift_options: (document.getElementById('setPhoneRegisterGiftOptions')?.value || '30,90,180,365,1825').trim(),
    announcement_enabled: document.getElementById('setAnnouncementEnabled').value === 'true',
    announcement_text: document.getElementById('setAnnouncementText').value.trim(),
    invite_reward_percent: Number(document.getElementById('setInviteRewardPercent')?.value ?? 10),
    recycle_retention_days: Number(document.getElementById('setRecycleRetentionDays')?.value ?? 30),
    ip_limit_24h: Number(document.getElementById('setIpLimit24h')?.value ?? 6),
    ip_ban_days: Number(document.getElementById('setIpBanDays')?.value ?? 3),
    vod_hot_count: Number(document.getElementById('setVodHotCount').value ?? 10),
    vod_web_free_open: (document.getElementById('setVodWebFreeOpen')?.value ?? 'true') === 'true',
    vod_preview_minutes: Number(document.getElementById('setVodPreviewMinutes').value ?? 30),
    vod_daily_free_limit: Number(document.getElementById('setVodDailyFreeLimit').value ?? 8),
    vod_history_limit: Number(document.getElementById('setVodHistoryLimit')?.value ?? 10),
    web_live_max_channels: Number(document.getElementById('setWebLiveMaxChannels')?.value ?? 5),
    barter_enabled: (document.getElementById('setBarterEnabled')?.value ?? 'true') === 'true',
    barter_title: (document.getElementById('setBarterTitle')?.value || '').trim(),
    barter_desc: (document.getElementById('setBarterDesc')?.value || '').trim(),
    onsite_enabled: document.getElementById('setOnsiteEnabled').value === 'true',
    onsite_price: Number(document.getElementById('setOnsitePrice').value ?? 99),
    onsite_title: document.getElementById('setOnsiteTitle').value.trim(),
    onsite_desc: document.getElementById('setOnsiteDesc').value.trim()
  };
  try {
    const res = await apiFetch('/api/admin/site-settings', { method: 'POST', body: JSON.stringify(payload) });
    const data = await res.json();
    if (!res.ok) { msg.textContent = data.error || '保存失败'; msg.classList.add('error'); showAdminToast(data.error || '保存失败', 'error', 3200); return; }
    msg.textContent = data.message || '保存成功！';
    msg.classList.add('ok');
    if (payload.site_icon_url) applyAdminBrandIcon(payload.site_icon_url);
    showAdminToast(data.message || '站点设置已保存！', 'ok', 2800);
  } catch (e) {
    msg.textContent = '网络错误';
    msg.classList.add('error');
    showAdminToast('保存失败：网络错误，请重试', 'error', 3000);
  }
}

// ================= 8. 动态套餐与阶梯早鸟折扣管理 =================
let pricingState = null;

async function loadPricingConfig() {
  try {
    const res = await apiFetch('/api/admin/pricing-config');
    const data = await res.json();
    if (!data.ok) return;
    pricingState = data.config;
    const fc = pricingState.flip_card || {
      enabled: true, title: '订购抽大奖', total_cards: 9,
      min_percent: 10, max_percent: 100, target_plans: [], end_date: ''
    };
    const st = data.flipCardState;
    const statusEl = document.getElementById('fcLiveStatusText');
    if (statusEl && st) {
      const scopeTxt = st.targetPlans && st.targetPlans.length > 0 ? `限 ${st.targetPlans.length} 个指定套餐` : '全场套餐通用';
      statusEl.textContent = !st.enabled
        ? '当前已关闭'
        : (st.isExpired
            ? `⏳ 活动已过截止日期 (${st.endDate})`
            : `✅ 进行中 · 购套餐核实开通即送 1 次抽奖 · ${st.totalCards} 选 1 赠送 +${st.minPercent}%~+${st.maxPercent}% 同套餐时长（100%=买一送一）· ${scopeTxt}`);
    }
    document.getElementById('fcEnabled').value = fc.enabled ? 'true' : 'false';
    document.getElementById('fcTitleInput').value = (!fc.title || /翻牌|叠加折扣|购套餐送抽奖/.test(fc.title)) ? '订购抽大奖' : fc.title;
    document.getElementById('fcTotalCards').value = String(fc.total_cards ?? 9);
    document.getElementById('fcMinPercent').value = fc.min_percent ?? 10;
    document.getElementById('fcMaxPercent').value = fc.max_percent ?? 100;
    document.getElementById('fcEndDate').value = fc.end_date || '';
    document.getElementById('couponsMasterEnabled').value = pricingState.coupons_enabled === true ? 'true' : 'false';
    syncCouponsMasterSwitchUI(pricingState.coupons_enabled === true);
    renderPlansEditor();
    renderFcTargetPlansCheckboxes(fc.target_plans || []);
  } catch (e) {}
}

function renderTiersEditor() {
  const box = document.getElementById('tiersContainer');
  const tiers = pricingState?.early_bird?.tiers || [];
  if (tiers.length === 0) {
    box.innerHTML = '<div class="muted">暂无阶梯区间，点击右上角「+ 新增折扣阶梯」添加（例如 1~100 名 60% 即 6 折）。</div>';
    return;
  }
  box.innerHTML = tiers.map((t, idx) => `
    <div class="tier-row">
      <label>起始名次<input type="number" min="1" value="${t.min_rank}" onchange="updateTierField(${idx}, 'min_rank', this.value)"></label>
      <label>截止名次<input type="number" min="1" value="${t.max_rank}" onchange="updateTierField(${idx}, 'max_rank', this.value)"></label>
      <label>折扣(%)如60=6折<input type="number" min="10" max="100" value="${t.discount_percent}" onchange="updateTierField(${idx}, 'discount_percent', this.value)"></label>
      <label>展示文案<input type="text" value="${escapeHtml(t.label || '')}" placeholder="如：前 100 名尊享 6 折" onchange="updateTierField(${idx}, 'label', this.value)"></label>
      <button type="button" class="btn-sm btn-reject" style="height:34px;" onclick="removeTier(${idx})">删除</button>
    </div>
  `).join('');
}

function updateTierField(idx, key, val) {
  if (!pricingState?.early_bird?.tiers?.[idx]) return;
  pricingState.early_bird.tiers[idx][key] = key === 'label' ? val : Number(val);
}

function addEarlyBirdTier() {
  if (!pricingState) return;
  if (!pricingState.early_bird) pricingState.early_bird = { enabled: true, title: '创始会员限时阶梯特惠', count_mode: 'paid_users', tiers: [] };
  const tiers = pricingState.early_bird.tiers;
  const lastMax = tiers.length > 0 ? Number(tiers[tiers.length - 1].max_rank || 0) : 0;
  const minR = lastMax + 1;
  const maxR = lastMax + 100;
  tiers.push({ min_rank: minR, max_rank: maxR, discount_percent: 80, label: `第 ${minR}~${maxR} 名尊享 8 折` });
  renderTiersEditor();
}

function removeTier(idx) {
  pricingState.early_bird.tiers.splice(idx, 1);
  renderTiersEditor();
}

const PLAN_CAT_RANK = { combo: 1, vod: 2, live: 3 };
const PLAN_CAT_META = {
  combo: { label: '🔥 点播直播', cls: 'combo' },
  vod:   { label: '🎬 纯点播',   cls: 'vod' },
  live:  { label: '📡 纯直播',   cls: 'live' }
};

function sortPlansStrictOrder(plans) {
  return [...(plans || [])].sort(
    (a, b) => (PLAN_CAT_RANK[a.category] || 9) - (PLAN_CAT_RANK[b.category] || 9) || Number(a.sort || 99) - Number(b.sort || 99)
  );
}

function renderFcTargetPlansCheckboxes(selectedCodes = []) {
  const box = document.getElementById('fcTargetPlansBox');
  if (!box) return;
  const selSet = new Set(Array.isArray(selectedCodes) ? selectedCodes : []);
  const plans = pricingState?.plans || [];
  if (plans.length === 0) {
    box.innerHTML = '<span class="muted">暂无套餐</span>';
    return;
  }
  box.innerHTML = plans.map(p => `
    <label class="ch-chip" style="margin:0;cursor:pointer;">
      <input type="checkbox" class="fc-plan-cb" value="${escapeHtml(p.code)}" style="width:auto;margin:0;" ${selSet.has(p.code) ? 'checked' : ''}>
      <span>${escapeHtml(p.name)} (¥${p.price})</span>
    </label>
  `).join('');
}

function renderPlansEditor() {
  const box = document.getElementById('plansEditorContainer');
  if (!pricingState) return;
  pricingState.plans = sortPlansStrictOrder(pricingState.plans);
  const plans = pricingState.plans;
  box.innerHTML = plans.map((p, idx) => {
    const meta = PLAN_CAT_META[p.category] || PLAN_CAT_META.combo;
    return `
    <div class="pricing-row-card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:8px;flex-wrap:wrap;">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <b>#${idx + 1} ${escapeHtml(p.name)}</b>
          <span class="plan-cat-badge ${meta.cls}">${meta.label}</span>
          <code>${escapeHtml(p.code)}</code>
        </div>
        <div style="display:flex;gap:10px;align-items:center;">
          <label style="margin:0;display:inline-flex;align-items:center;gap:4px;"><input type="checkbox" style="width:auto;margin:0;" ${p.featured ? 'checked' : ''} onchange="updatePlanField(${idx}, 'featured', this.checked)"> 主推高亮</label>
          <label style="margin:0;display:inline-flex;align-items:center;gap:4px;"><input type="checkbox" style="width:auto;margin:0;" ${p.enabled !== false ? 'checked' : ''} onchange="updatePlanField(${idx}, 'enabled', this.checked)"> 上架启用</label>
          <button type="button" class="btn-sm btn-reject" onclick="removePlanRow(${idx})">删除</button>
        </div>
      </div>
      <div class="pricing-grid-4">
        <label>套餐代码(唯一)<input type="text" value="${escapeHtml(p.code)}" onchange="updatePlanField(${idx}, 'code', this.value)"></label>
        <label>套餐名称<input type="text" value="${escapeHtml(p.name)}" onchange="updatePlanField(${idx}, 'name', this.value)"></label>
        <label>所属分类（点播直播）
          <select onchange="updatePlanField(${idx}, 'category', this.value); renderPlansEditor();">
            <option value="combo" ${p.category === 'combo' ? 'selected' : ''}>🔥 点播直播包</option>
            <option value="vod" ${p.category === 'vod' ? 'selected' : ''}>🎬 纯点播</option>
            <option value="live" ${p.category === 'live' ? 'selected' : ''}>📡 纯直播</option>
          </select>
        </label>
        <label>原价 (元)<input type="number" step="0.1" min="0.1" value="${p.price}" onchange="updatePlanField(${idx}, 'price', Number(this.value))"></label>
        <label>点播天数<input type="number" min="0" value="${p.vodDays}" onchange="updatePlanField(${idx}, 'vodDays', Number(this.value))"></label>
        <label>直播天数<input type="number" min="0" value="${p.liveDays}" onchange="updatePlanField(${idx}, 'liveDays', Number(this.value))"></label>
        <label>角标文案<input type="text" value="${escapeHtml(p.tag || '')}" onchange="updatePlanField(${idx}, 'tag', this.value)"></label>
        <label>组内排序权重<input type="number" value="${p.sort || (idx + 1)}" onchange="updatePlanField(${idx}, 'sort', Number(this.value))"></label>
      </div>
      <label style="margin-top:8px;font-size:0.78rem;">套餐简介
        <input type="text" value="${escapeHtml(p.desc || '')}" onchange="updatePlanField(${idx}, 'desc', this.value)">
      </label>
    </div>`;
  }).join('');
}

function updatePlanField(idx, key, val) {
  if (!pricingState?.plans?.[idx]) return;
  pricingState.plans[idx][key] = val;
}

function addNewPlanRow() {
  if (!pricingState) return;
  const n = pricingState.plans.length + 1;
  pricingState.plans.push({
    code: 'custom_' + Date.now().toString().slice(-4),
    name: '新自定义套餐',
    category: 'combo',
    desc: '点播 + 直播尊享权益',
    price: 19.9,
    vodDays: 90,
    liveDays: 90,
    tag: '限时季卡',
    featured: false,
    enabled: true,
    sort: n
  });
  renderPlansEditor();
}

function removePlanRow(idx) {
  if (!confirm('确认删除此套餐？')) return;
  pricingState.plans.splice(idx, 1);
  renderPlansEditor();
}

async function savePricingConfig() {
  if (!pricingState) return;
  pricingState.coupons_enabled = document.getElementById('couponsMasterEnabled').value === 'true';
  const checkedPlans = Array.from(document.querySelectorAll('.fc-plan-cb:checked')).map(cb => cb.value).filter(Boolean);
  pricingState.flip_card = {
    enabled: document.getElementById('fcEnabled')?.value === 'true',
    title: (document.getElementById('fcTitleInput')?.value || '').trim() || '订购抽大奖',
    total_cards: Number(document.getElementById('fcTotalCards')?.value || 9),
    min_percent: Number(document.getElementById('fcMinPercent')?.value || 10),
    max_percent: Number(document.getElementById('fcMaxPercent')?.value || 100),
    target_plans: checkedPlans,
    end_date: (document.getElementById('fcEndDate')?.value || '').trim()
  };
  const msg = document.getElementById('pricingMsg');
  msg.textContent = '正在保存至 Cloudflare KV...';
  msg.className = 'msg';
  try {
    const res = await apiFetch('/api/admin/pricing-config', { method: 'POST', body: JSON.stringify(pricingState) });
    const data = await res.json();
    if (!res.ok) { msg.textContent = data.error || '保存失败'; msg.classList.add('error'); showAdminToast(data.error || '保存失败', 'error', 3200); return; }
    msg.textContent = data.message || '保存成功！';
    msg.classList.add('ok');
    showAdminToast(data.message || '套餐与优惠配置已保存！', 'ok', 2800);
    loadPricingConfig();
  } catch (e) {
    msg.textContent = '网络错误';
    msg.classList.add('error');
    showAdminToast('保存失败：网络错误，请重试', 'error', 3000);
  }
}

// ================= 9. 后台点播源平台管理（增删、排序、脱敏防泄密） =================
let vodCfgState = null;

async function loadVodSitesConfig(showFeedback = false) {
  const btn = document.getElementById('reloadVodSitesBtn');
  if (showFeedback && btn) { btn.disabled = true; btn.textContent = '⏳ 刷新中...'; }
  try {
    const res = await apiFetch('/api/admin/vod-sites?_t=' + Date.now());
    const data = await res.json();
    if (!data.ok) {
      if (showFeedback) showAdminToast(data.error || '刷新失败', 'error', 2600);
      return;
    }
    vodCfgState = data.config || { mask_names: true, sites: [] };
    document.getElementById('vodMaskNamesToggle').value = vodCfgState.mask_names ? 'true' : 'false';
    renderVodSitesEditor();
    if (showFeedback) {
      const cnt = (vodCfgState.sites || []).length;
      showAdminToast(`已刷新！当前共 ${cnt} 个点播平台`, 'ok', 2200);
    }
  } catch (e) {
    if (showFeedback) showAdminToast('网络异常，刷新失败', 'error', 2600);
  } finally {
    if (showFeedback && btn) { btn.disabled = false; btn.textContent = '🔄 刷新列表'; }
  }
}

function renderVodSitesEditor() {
  if (!vodCfgState) return;
  const list = vodCfgState.sites || [];
  const enabledCnt = list.filter(s => s.enabled !== false).length;
  const updStr = vodCfgState.updated_at ? ` · 最近更新: ${String(vodCfgState.updated_at).replace('T', ' ').slice(0, 19)}` : '';
  const webStr = '（全平台完整保留，各用户端按自家宽带独立测速排序）';
  document.getElementById('vodSitesSummary').textContent = `共 ${list.length} 条配置，当前启用 ${enabledCnt} 条${webStr}${updStr}`;
  const box = document.getElementById('vodSitesContainer');
  if (list.length === 0) {
    box.innerHTML = '<p class="muted">暂无点播源，点击右上角「+ 新增点播源」或「🚀 触发点播体检与豆瓣同步」。</p>';
    return;
  }
  box.innerHTML = list.map((s, idx) => {
    const tags = [];
    tags.push(`<span style="font-size:0.74rem;padding:2px 8px;border-radius:99px;background:rgba(16,185,129,0.18);color:#34d399;font-weight:700;">固定代号 ${escapeHtml(s.alias || indexToRouteAlias(idx))}</span>`);
    if (s.tvboxPlayable === true) {
      tags.push('<span style="font-size:0.74rem;padding:2px 8px;border-radius:99px;background:rgba(16,185,129,0.16);color:#34d399;font-weight:700;">✅ TVBox实测可播</span>');
    }
    if (Array.isArray(s.categories) && s.categories.length > 0) {
      tags.push(`<span style="font-size:0.74rem;padding:2px 8px;border-radius:99px;background:rgba(56,189,248,0.15);color:#38bdf8;font-weight:700;">📂 纯净分类 ${s.categories.length}个</span>`);
    }
    if (s.userVerified) {
      tags.push('<span style="font-size:0.74rem;padding:2px 8px;border-radius:99px;background:rgba(245,158,11,0.18);color:#fbbf24;font-weight:800;">🛡️ 用户实测可用(受保护)</span>');
    }
    if (s.healthScore !== undefined) {
      const scColor = s.healthScore >= 80 ? '#34d399' : (s.healthScore >= 60 ? '#fbbf24' : '#f87171');
      tags.push(`<span style="font-size:0.74rem;padding:2px 7px;border-radius:99px;background:rgba(59,130,246,0.16);color:${scColor};font-weight:700;">健康分 ${s.healthScore}</span>`);
    }
    if (s.resolution) {
      tags.push(`<span style="font-size:0.74rem;padding:2px 7px;border-radius:99px;background:#1e293b;color:#cbd5e1;">${escapeHtml(s.resolution)}</span>`);
    }
    if (s.adCount !== undefined) {
      const adColor = s.adCount === 0 ? '#34d399' : (s.adCount <= 2 ? '#fbbf24' : '#f87171');
      tags.push(`<span style="font-size:0.74rem;padding:2px 7px;border-radius:99px;background:#1e293b;color:${adColor};">插播广告:${s.adCount}</span>`);
    }
    const tagRow = tags.length > 0 ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px;">${tags.join('')}</div>` : '';

    return `
    <div class="pricing-row-card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:8px;flex-wrap:wrap;">
        <div>
          <b>#${String(idx + 1).padStart(2, '0')} ${escapeHtml(s.realName || s.key)} <span class="muted" style="font-weight:400;">→ 对外展示：${escapeHtml(s.alias || '')}</span></b>
          ${tagRow}
        </div>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
          <label style="margin:0;display:inline-flex;align-items:center;gap:4px;"><input type="checkbox" style="width:auto;margin:0;" ${s.enabled !== false ? 'checked' : ''} onchange="updateVodField(${idx}, 'enabled', this.checked)"> 启用</label>
          <button type="button" class="btn-sm btn-detail" onclick="moveVodSite(${idx}, -1)">↑上移</button>
          <button type="button" class="btn-sm btn-detail" onclick="moveVodSite(${idx}, 1)">↓下移</button>
          <button type="button" class="btn-sm btn-reject" onclick="removeVodSite(${idx})">删除</button>
        </div>
      </div>
      <div class="pricing-grid-4">
        <label>内部真实名称(仅后台可见)<input type="text" value="${escapeHtml(s.realName || s.key)}" onchange="updateVodField(${idx}, 'realName', this.value)"></label>
        <label>对外脱敏代号(前台/电视显示)<input type="text" value="${escapeHtml(s.alias || '')}" onchange="updateVodField(${idx}, 'alias', this.value)"></label>
        <label style="grid-column:span 2;">采集站 API 接口地址 (JSON)<input type="url" value="${escapeHtml(s.api || '')}" onchange="updateVodField(${idx}, 'api', this.value)"></label>
      </div>
    </div>`;
  }).join('');
}

async function doTriggerVodWorkflow() {
  const msg = document.getElementById('vodWfMsg');
  const btn = document.getElementById('confirmTriggerVodWfBtn');
  msg.textContent = '正在请求 GitHub Actions...';
  msg.className = 'msg';
  if (btn) btn.disabled = true;
  const payload = {
    run_audit: 'true',
    require_tvbox_playable: document.getElementById('vodWfRequirePlayable')?.value || 'true',
    run_discovery: document.getElementById('vodWfDiscovery').value,
    max_sites: document.getElementById('vodWfMaxSites').value,
    sync_to_kv: document.getElementById('vodWfSyncKv').value,
    only_web_playable_for_hot: document.getElementById('vodWfOnlyWeb').value
  };
  try {
    const res = await apiFetch('/api/admin/trigger-vod-workflow', { method: 'POST', body: JSON.stringify(payload) });
    const data = await res.json();
    if (!res.ok) {
      msg.textContent = data.error || '触发失败';
      msg.classList.add('error');
      showAdminToast(data.error || '触发失败', 'error', 3200);
    } else {
      msg.textContent = data.message || '触发成功！';
      msg.classList.add('ok');
      showAdminToast('已触发点播体检工作流！约 1~2 分钟后点刷新查看', 'ok', 3200);
      setTimeout(() => document.getElementById('vodWorkflowModal').classList.add('hidden'), 1200);
    }
  } catch (e) {
    msg.textContent = '网络请求异常';
    msg.classList.add('error');
    showAdminToast('网络请求异常', 'error', 3000);
  } finally {
    if (btn) btn.disabled = false;
  }
}

function updateVodField(idx, key, val) {
  if (!vodCfgState?.sites?.[idx]) return;
  vodCfgState.sites[idx][key] = val;
}

function moveVodSite(idx, delta) {
  const arr = vodCfgState?.sites || [];
  const target = idx + delta;
  if (target < 0 || target >= arr.length) return;
  [arr[idx], arr[target]] = [arr[target], arr[idx]];
  renderVodSitesEditor();
}

function removeVodSite(idx) {
  if (!confirm('确认删除该点播资源站？')) return;
  vodCfgState.sites.splice(idx, 1);
  renderVodSitesEditor();
}

function addVodSiteRow() {
  if (!vodCfgState) vodCfgState = { mask_names: true, sites: [] };
  const n = vodCfgState.sites.length + 1;
  vodCfgState.sites.push({
    key: 'vod_' + Date.now().toString().slice(-5),
    realName: '新点播资源站',
    alias: indexToRouteAlias(n - 1),
    api: 'https://',
    enabled: true
  });
  renderVodSitesEditor();
}

function cleanAdminSiteName(name) {
  const s = String(name || '').trim();
  const c = s.replace(/(?:资源网|资源站|资源)+$/, '').trim();
  return c || s;
}

async function autoMaskVodAliases() {
  if (!vodCfgState?.sites || vodCfgState.sites.length === 0) return;
  const btn = document.getElementById('autoMaskVodBtn');
  const msg = document.getElementById('vodCfgMsg');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ 正在提取 m3u8 前缀...'; }
  if (msg) { msg.textContent = '正在实时探测各平台接口的 vod_play_from（提取 m3u8 前面的字母，如 sub / modu / uk），请稍候...'; msg.className = 'msg'; }
  try {
    const res = await apiFetch('/api/admin/vod-sites/detect-aliases', {
      method: 'POST',
      body: JSON.stringify({ sites: vodCfgState.sites })
    });
    const data = await res.json();
    if (!res.ok || !Array.isArray(data.sites)) {
      if (msg) { msg.textContent = data.error || '提取失败'; msg.classList.add('error'); }
      showAdminToast(data.error || '提取失败', 'error', 3000);
      return;
    }
    vodCfgState.sites = data.sites;
    renderVodSitesEditor();
    const okMsg = data.message || `已自动提取 ${data.detectedCount}/${data.totalCount} 个平台的 m3u8 前缀代号，请点保存生效`;
    if (msg) { msg.textContent = okMsg; msg.classList.add('ok'); }
    showAdminToast(okMsg, 'ok', 3200);
  } catch (e) {
    if (msg) { msg.textContent = '网络请求异常，请重试'; msg.classList.add('error'); }
    showAdminToast('网络请求异常', 'error', 2800);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '🪄 一键提取 m3u8 前缀代号'; }
  }
}

async function saveVodSitesConfig() {
  if (!vodCfgState) return;
  vodCfgState.mask_names = document.getElementById('vodMaskNamesToggle').value === 'true';
  const msg = document.getElementById('vodCfgMsg');
  msg.textContent = '正在保存至 Cloudflare KV...';
  msg.className = 'msg';
  try {
    const res = await apiFetch('/api/admin/vod-sites', { method: 'POST', body: JSON.stringify(vodCfgState) });
    const data = await res.json();
    if (!res.ok) { msg.textContent = data.error || '保存失败'; msg.classList.add('error'); showAdminToast(data.error || '保存失败', 'error', 3200); return; }
    vodCfgState = data.config;
    renderVodSitesEditor();
    msg.textContent = data.message || '保存成功！';
    msg.classList.add('ok');
    showAdminToast(data.message || '点播源配置已保存！', 'ok', 2800);
  } catch (e) {
    msg.textContent = '网络错误';
    msg.classList.add('error');
    showAdminToast('保存失败：网络错误，请重试', 'error', 3000);
  }
}

async function adminDeleteTicket(ticketNo) {
  if (!confirm(`确认删除工单 ${ticketNo}？`)) return;
  const res = await apiFetch('/api/admin/ticket/delete', { method: 'POST', body: JSON.stringify({ ticketNo }) });
  const data = await res.json();
  alert(data.message || data.error);
  loadTickets();
  loadStats();
}

async function adminBatchDeleteTickets() {
  const checked = Array.from(document.querySelectorAll('.admin-tk-cb:checked')).map(cb => cb.value);
  if (checked.length === 0) { alert('请先勾选要删除的工单'); return; }
  if (!confirm(`确认一键批量删除选中的 ${checked.length} 条工单？`)) return;
  const res = await apiFetch('/api/admin/ticket/batch-delete', { method: 'POST', body: JSON.stringify({ ticketNos: checked }) });
  const data = await res.json();
  alert(data.message || data.error);
  loadTickets();
  loadStats();
}

async function refreshVodHotCacheAdmin() {
  const btn = document.getElementById('refreshVodHotBtn');
  const msg = document.getElementById('siteSettingsMsg');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ 正在抓取各专线热门片...'; }
  if (msg) { msg.textContent = '正在从已启用的点播专线聚合热门影片，请稍候 5~10 秒...'; msg.className = 'msg'; }
  try {
    const res = await apiFetch('/api/admin/vod-hot/refresh', { method: 'POST' });
    const data = await res.json();
    if (!res.ok) {
      if (msg) { msg.textContent = data.error || '刷新失败'; msg.classList.add('error'); }
      showAdminToast(data.error || '刷新失败', 'error', 3200);
    } else {
      if (msg) { msg.textContent = '✅ ' + (data.message || '热门影片缓存已刷新'); msg.classList.add('ok'); }
      showAdminToast(data.message || '热门影片缓存已刷新！', 'ok', 2800);
    }
  } catch (e) {
    if (msg) { msg.textContent = '网络异常，请重试'; msg.classList.add('error'); }
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '🔄 立即刷新热门影片缓存'; }
  }
}

async function resetVodWebStatusMap() {
  if (!confirm('确认重置所有平台的「网页可播 / 仅TVBox」实测归类？重置后，用户下次在网页端播放时将重新自动实测归类。')) return;
  try {
    const res = await apiFetch('/api/admin/vod-web-status/reset', { method: 'POST' });
    const data = await res.json();
    if (!res.ok) { showAdminToast(data.error || '重置失败', 'error', 3000); return; }
    showAdminToast(data.message || '已重置实测归类', 'ok', 2800);
    loadVodSitesConfig();
  } catch (e) {
    showAdminToast('网络异常', 'error', 2800);
  }
}

function updateAdminIconPreview() {
  const inp = document.getElementById('setSiteIconUrl');
  const img = document.getElementById('siteIconPreview');
  if (!inp || !img) return;
  const u = inp.value.trim();
  if (/^https?:\/\//i.test(u)) {
    img.src = u;
    img.classList.remove('hidden');
  } else {
    img.classList.add('hidden');
  }
}

function applyRecommendedPlansTemplate() {
  if (!pricingState) return;
  if (!confirm('确认将套餐列表替换为高转化阶梯模板（¥9.9月卡 / ¥24.9季卡 / ¥58.8年卡 / ¥98两年卡 / ¥39.8纯点播 / ¥39.8纯直播）？\n替换后仍需点击右上角「保存」才会正式生效。')) return;
  pricingState.plans = [
    { code: 'combo_30',  name: '点播直播尝鲜月卡', category: 'combo', desc: '21站高清点播 + 49台央卫视直播，一杯奶茶钱先体验一个月', price: 9.9,  vodDays: 30,  liveDays: 30,  tag: '⚡ 新客尝鲜', featured: false, enabled: true, sort: 1 },
    { code: 'combo_90',  name: '点播直播季卡',     category: 'combo', desc: '完整点播 + 高清直播双权益，折合 ¥0.28/天', price: 24.9, vodDays: 90,  liveDays: 90,  tag: '超值季卡', featured: false, enabled: true, sort: 2 },
    { code: 'combo_365', name: '点播直播全年包',   category: 'combo', desc: '21站高清点播 + 49台央卫视高清直播，折合 ¥0.16/天一链搞定', price: 58.8, vodDays: 365, liveDays: 365, tag: '🔥 90%家庭首选', featured: true, enabled: true, sort: 3 },
    { code: 'combo_730', name: '点播直播两年包',   category: 'combo', desc: '老客续费最省钱方案，折合 ¥0.13/天，有效期内自动维护', price: 98.0, vodDays: 730, liveDays: 730, tag: '💎 超低日均', featured: true, enabled: true, sort: 4 },
    { code: 'vod_365',   name: '纯点播全年会员',   category: 'vod',   desc: '全部高速影视点播接口 + 网页搜片不限时（附赠免费体验直播）', price: 39.8, vodDays: 365, liveDays: 0,   tag: '纯点播年卡', featured: false, enabled: true, sort: 5 },
    { code: 'live_365',  name: '高清直播全年会员', category: 'live',  desc: '49个央视与省级卫视高清源，自动测速去失效，长辈看电视首选', price: 39.8, vodDays: 0,   liveDays: 365, tag: '纯直播年卡', featured: false, enabled: true, sort: 6 }
  ];
  renderPlansEditor();
  showAdminToast('已载入高转化套餐模板，核对后请点右上角「保存」生效', 'ok', 3000);
}

async function resetUserPassword(userId) {
  if (!confirm('确认为该用户生成一个新的 8 位随机登录密码？重置后旧密码将立即失效！')) return;
  const res = await apiFetch('/api/admin/user/reset-password', { method: 'POST', body: JSON.stringify({ id: userId }) });
  const data = await res.json();
  alert(data.message || data.error);
}

// ================= 删除注册用户 / 订单（需重新输入后台登录密码）与回收站管理 =================
async function deleteOrdersWithPwd(orderNos) {
  if (!Array.isArray(orderNos) || orderNos.length === 0) return;
  const pwd = prompt(`⚠️ 确认删除选中的 ${orderNos.length} 笔订单（将移入回收站，可恢复）？\n\n请重新输入后台登录密码以确认：`);
  if (pwd === null || !pwd.trim()) return;
  try {
    const res = await apiFetch('/api/admin/order/delete', {
      method: 'POST',
      body: JSON.stringify({ orderNos, password: pwd.trim() })
    });
    const data = await res.json();
    if (!res.ok) { showAdminToast(data.error || '删除失败', 'error', 3000); return; }
    showAdminToast(data.message || '已移入回收站', 'ok', 2600);
    const sel = document.getElementById('orderSelectAll');
    if (sel) sel.checked = false;
    loadAll();
  } catch (e) { showAdminToast('网络错误', 'error', 2600); }
}

function batchDeleteOrders() {
  const checked = Array.from(document.querySelectorAll('.order-cb:checked')).map(cb => cb.value);
  if (checked.length === 0) { showAdminToast('请先勾选要删除的订单', 'error', 2200); return; }
  deleteOrdersWithPwd(checked);
}

async function deleteUsersWithPwd(ids, label = '') {
  if (!Array.isArray(ids) || ids.length === 0) return;
  const tip = label ? `用户「${label}」` : `选中的 ${ids.length} 位用户`;
  const pwd = prompt(`⚠️ 危险操作：删除${tip}将同时删除其名下全部订单、工单、访问日志与邀请数据（全部备份至回收站，可一键恢复）。\n\n请重新输入后台登录密码以确认：`);
  if (pwd === null || !pwd.trim()) return;
  try {
    const res = await apiFetch('/api/admin/user/delete', {
      method: 'POST',
      body: JSON.stringify({ ids, password: pwd.trim() })
    });
    const data = await res.json();
    if (!res.ok) { showAdminToast(data.error || '删除失败', 'error', 3000); return; }
    showAdminToast(data.message || '已删除并移入回收站', 'ok', 2800);
    const sel = document.getElementById('userSelectAll');
    if (sel) sel.checked = false;
    loadUsers(document.getElementById('userSearch').value.trim());
    loadStats();
  } catch (e) { showAdminToast('网络错误', 'error', 2600); }
}

function batchDeleteUsers() {
  const checked = Array.from(document.querySelectorAll('.user-cb:checked')).map(cb => Number(cb.value));
  if (checked.length === 0) { showAdminToast('请先勾选要删除的用户', 'error', 2200); return; }
  deleteUsersWithPwd(checked);
}

async function loadRecycleBin() {
  const tbody = document.getElementById('recycleBody');
  if (!tbody) return;
  tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:#94a3b8;">加载中...</td></tr>';
  try {
    const res = await apiFetch('/api/admin/recycle');
    const data = await res.json();
    const desc = document.getElementById('recycleRetentionDesc');
    if (desc && data.retentionDays) {
      desc.textContent = `已删除的用户（含关联订单/工单/邀请数据）与订单当前保留 ${data.retentionDays} 天（可在「站点设置 → 数量与期限」修改），过期自动清理。`;
    }
    const items = data.items || [];
    if (items.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:#94a3b8;">回收站为空</td></tr>';
      return;
    }
    const now = Date.now();
    tbody.innerHTML = items.map(it => {
      const remDays = Math.max(1, Math.ceil((Number(it.expiresAt || 0) - now) / (24 * 3600 * 1000)));
      const typeBadge = it.type === 'user'
        ? '<span class="plan-cat-badge vod">👤 用户+全关联</span>'
        : '<span class="plan-cat-badge combo">📦 订单</span>';
      return `<tr>
        <td>${typeBadge}</td>
        <td><b>${escapeHtml(it.title)}</b></td>
        <td class="muted">${escapeHtml(it.subtitle || '-')}</td>
        <td>${formatTime(it.deletedAt)}</td>
        <td><span style="color:#fbbf24;font-weight:700;">剩 ${remDays} 天</span></td>
        <td>
          <div class="action-btns">
            <button class="btn-sm btn-approve" onclick="restoreRecycleItem('${escapeHtml(it.id)}')">↩️ 恢复</button>
            <button class="btn-sm btn-reject" onclick="purgeRecycleItem('${escapeHtml(it.id)}', false)">彻底删除</button>
          </div>
        </td>
      </tr>`;
    }).join('');
  } catch (e) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:#f87171;">加载失败</td></tr>';
  }
}

async function restoreRecycleItem(id) {
  if (!confirm('确认从回收站恢复此条目（含关联数据）？')) return;
  try {
    const res = await apiFetch('/api/admin/recycle/restore', { method: 'POST', body: JSON.stringify({ id }) });
    const data = await res.json();
    if (!res.ok) { showAdminToast(data.error || '恢复失败', 'error', 3200); return; }
    showAdminToast(data.message || '恢复成功！', 'ok', 2800);
    loadRecycleBin();
    loadStats();
  } catch (e) { showAdminToast('网络错误', 'error', 2600); }
}

async function purgeRecycleItem(id, purgeAll = false) {
  const tip = purgeAll ? '彻底清空回收站内全部数据（不可恢复）' : '彻底删除此条记录（不可恢复）';
  const pwd = prompt(`⚠️ 确认${tip}？\n\n请重新输入后台登录密码：`);
  if (pwd === null || !pwd.trim()) return;
  try {
    const res = await apiFetch('/api/admin/recycle/purge', {
      method: 'POST',
      body: JSON.stringify({ id, purgeAll, password: pwd.trim() })
    });
    const data = await res.json();
    if (!res.ok) { showAdminToast(data.error || '操作失败', 'error', 3000); return; }
    showAdminToast(data.message || '已彻底删除', 'ok', 2600);
    loadRecycleBin();
  } catch (e) { showAdminToast('网络错误', 'error', 2600); }
}

function updateAdminQrPreviews() {
  [['setWechatQrUrl', 'wechatQrPreview'], ['setAlipayQrUrl', 'alipayQrPreview']].forEach(([inpId, imgId]) => {
    const u = (document.getElementById(inpId)?.value || '').trim();
    const img = document.getElementById(imgId);
    if (!img) return;
    if (/^https?:\/\//i.test(u)) { img.src = u; img.classList.remove('hidden'); }
    else img.classList.add('hidden');
  });
}

// ================= 直播画面审核 (R2 截图 + 保护池 + 删源拉黑 + 改名同步三文件) =================
let liveReviewItems = [];
let liveReviewPage = 1;
const LIVE_REVIEW_PAGE_SIZE = 100;

async function loadLiveReview() {
  loadLiveIpBlacklist();
  const grid = document.getElementById('liveReviewGrid');
  if (grid) grid.innerHTML = '<div class="muted">正在加载直播源与 R2 画面截图...</div>';
  try {
    const res = await apiFetch('/api/admin/live-review');
    const data = await res.json();
    if (!data.ok) return;
    liveReviewItems = data.items || [];
    const hasShotCnt = liveReviewItems.filter(x => Boolean(x.shotUrl)).length;
    const noShotCnt = liveReviewItems.length - hasShotCnt;
    const sum = document.getElementById('liveReviewSummary');
    if (sum) {
      const r2Txt = data.hasR2 ? 'R2 已连接' : '提示：尚未在 Worker 绑定 LIVE_R2';
      sum.textContent = `有效源总数：${data.totalStreams} 条（有截图 ${hasShotCnt} / 无截图 ${noShotCnt}） · 已锁定保护 ${data.protectedCount} 条 · 黑名单 ${data.blacklistCount} 条 · ${r2Txt}`;
    }
    renderLiveReviewGrid();
  } catch (e) {
    if (grid) grid.innerHTML = '<div class="muted" style="color:#f87171;">加载失败</div>';
  }
}

function goLiveReviewPage(p) {
  liveReviewPage = Math.max(1, Number(p) || 1);
  renderLiveReviewGrid();
  document.getElementById('panelLivereview')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderLiveReviewGrid() {
  const grid = document.getElementById('liveReviewGrid');
  const pagerTop = document.getElementById('liveReviewPagerTop');
  const pagerBot = document.getElementById('liveReviewPagerBottom');
  if (!grid) return;
  const q = (document.getElementById('liveReviewSearch')?.value || '').trim().toLowerCase();
  const mode = document.getElementById('liveReviewFilter')?.value || 'all';
  const filtered = liveReviewItems.filter(it => {
    if (mode === 'migu' && !it.isMigu) return false;
    if (mode === 'protected' && !it.protected) return false;
    if (mode === 'has_shot' && !it.shotUrl) return false;
    if (mode === 'no_shot' && it.shotUrl) return false;
    if (q && !it.channel.toLowerCase().includes(q) && !it.url.toLowerCase().includes(q)) return false;
    return true;
  });

  if (filtered.length === 0) {
    grid.innerHTML = '<div class="muted">没有匹配的直播源</div>';
    if (pagerTop) pagerTop.innerHTML = '';
    if (pagerBot) pagerBot.innerHTML = '';
    return;
  }

  const totalPages = Math.max(1, Math.ceil(filtered.length / LIVE_REVIEW_PAGE_SIZE));
  if (liveReviewPage > totalPages) liveReviewPage = totalPages;
  const startIdx = (liveReviewPage - 1) * LIVE_REVIEW_PAGE_SIZE;
  const pageItems = filtered.slice(startIdx, startIdx + LIVE_REVIEW_PAGE_SIZE);

  const pagerHtml = `
    <span class="muted">当前筛选 ${filtered.length} 条 · 第 <b>${liveReviewPage}</b> / ${totalPages} 页（每页 ${LIVE_REVIEW_PAGE_SIZE} 条，4×25）</span>
    <button type="button" class="btn-sm btn-detail" ${liveReviewPage <= 1 ? 'disabled' : ''} onclick="goLiveReviewPage(${liveReviewPage - 1})">← 上一页</button>
    <button type="button" class="btn-sm btn-detail" ${liveReviewPage >= totalPages ? 'disabled' : ''} onclick="goLiveReviewPage(${liveReviewPage + 1})">下一页 →</button>
  `;
  if (pagerTop) pagerTop.innerHTML = pagerHtml;
  if (pagerBot) pagerBot.innerHTML = pagerHtml;

  grid.innerHTML = pageItems.map((it, idx) => {
    const safeUrl = escapeHtml(it.url).replace(/'/g, "\'");
    const safeCh = escapeHtml(it.channel).replace(/'/g, "\'");
    const badges = [
      it.isMigu ? '<span class="plan-cat-badge combo">⚡ 咪咕</span>' : '',
      it.protected ? '<span class="plan-cat-badge live">🔒 保护</span>' : ''
    ].filter(Boolean).join('');
    const thumb = it.shotUrl
      ? `<img src="${escapeHtml(it.shotUrl)}" loading="lazy" alt="${escapeHtml(it.channel)}" onerror="this.outerHTML='<span>暂无 R2 截图</span>'">`
      : '<span>暂无 R2 截图</span>';
    return `
      <div class="shot-card ${it.protected ? 'protected' : ''}">
        <div class="shot-thumb">
          ${thumb}
          <div class="shot-badges">${badges}</div>
          <label class="shot-check-wrap" title="勾选批量删除"><input type="checkbox" class="lr-cb" value="${escapeHtml(it.url)}" onchange="onLiveReviewCbChange(this)"></label>
        </div>
        <div class="shot-body" style="padding:8px 9px;gap:4px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;font-size:0.82rem;">
            <b style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">#${startIdx + idx + 1} ${escapeHtml(it.channel)}</b>
            <span class="muted" style="font-size:0.7rem;flex-shrink:0;">${escapeHtml(it.group)}</span>
          </div>
          <div class="muted" style="font-size:0.7rem;word-break:break-all;max-height:28px;overflow:hidden;" title="${escapeHtml(it.url)}">${escapeHtml(it.url)}</div>
          <div class="action-btns" style="margin-top:3px;flex-wrap:wrap;gap:4px;">
            <button type="button" class="btn-sm ${it.protected ? 'btn-approve' : 'btn-detail'}" style="padding:3px 7px;font-size:0.72rem;" onclick="doLiveReviewAction('toggle_protect', '${safeUrl}', '${safeCh}')">${it.protected ? '🔓取消' : '🔒保护'}</button>
            <button type="button" class="btn-sm btn-extend" style="padding:3px 7px;font-size:0.72rem;" onclick="renameLiveReviewStream('${safeUrl}', '${safeCh}')">✏️改名</button>
            <button type="button" class="btn-sm btn-reject" style="padding:3px 7px;font-size:0.72rem;" onclick="doLiveReviewAction('delete', '${safeUrl}', '${safeCh}')">🗑️删黑</button>
            <button type="button" class="btn-sm btn-reject" style="padding:3px 7px;font-size:0.72rem;background:rgba(245,158,11,0.2);color:#fbbf24;" title="拉黑此广告源服务器 IP，一键清理该 IP 下所有直播源" onclick="banIpFromLiveReview('${safeUrl}', '${safeCh}')">🚫拉黑IP</button>
          </div>
        </div>
      </div>`;
  }).join('');
  updateLiveReviewSelectedCount();
}

function onLiveReviewCbChange(cb) {
  cb.closest('.shot-card')?.classList.toggle('selected', cb.checked);
  updateLiveReviewSelectedCount();
}

function updateLiveReviewSelectedCount() {
  const all = document.querySelectorAll('.lr-cb');
  const checked = document.querySelectorAll('.lr-cb:checked');
  const cntEl = document.getElementById('lrSelCount');
  if (cntEl) cntEl.textContent = String(checked.length);
  const selAll = document.getElementById('liveReviewSelectAll');
  if (selAll) selAll.checked = all.length > 0 && checked.length === all.length;
}

async function batchDeleteLiveReview() {
  const urls = Array.from(document.querySelectorAll('.lr-cb:checked')).map(cb => cb.value).filter(Boolean);
  if (urls.length === 0) {
    showAdminToast('请先勾选要删除的直播源', 'error', 2200);
    return;
  }
  if (!confirm(`确认批量删除选中的 ${urls.length} 条直播源并加入黑名单？\n将同步更新 live.txt / test.txt / live.m3u。`)) return;
  try {
    const res = await apiFetch('/api/admin/live-review/action', {
      method: 'POST',
      body: JSON.stringify({ action: 'batch_delete', streamUrls: urls })
    });
    const data = await res.json();
    if (!res.ok) { showAdminToast(data.error || '批量删除失败', 'error', 3000); return; }
    showAdminToast(data.message || `已批量删除 ${urls.length} 条源`, 'ok', 2800);
    loadLiveReview();
  } catch (e) { showAdminToast('网络错误', 'error', 2600); }
}

async function renameLiveReviewStream(streamUrl, curChannel) {
  const next = prompt(`将此直播源从「${curChannel}」改名/移动到哪个频道？（如 CCTV-1 综合 / 湖南卫视）`, curChannel);
  if (!next || !next.trim() || next.trim() === curChannel) return;
  await doLiveReviewAction('rename', streamUrl, curChannel, next.trim());
}

async function doLiveReviewAction(action, streamUrl, channel, newChannel = '') {
  if (action === 'delete' && !confirm(`确认删除「${channel}」的此条源并拉黑？将同步更新 live.txt / test.txt / live.m3u。`)) return;
  try {
    const res = await apiFetch('/api/admin/live-review/action', {
      method: 'POST',
      body: JSON.stringify({ action, streamUrl, channel, newChannel })
    });
    const data = await res.json();
    if (!res.ok) { showAdminToast(data.error || '操作失败', 'error', 3000); return; }
    showAdminToast(data.message || '操作成功', 'ok', 2600);
    loadLiveReview();
  } catch (e) { showAdminToast('网络错误', 'error', 2600); }
}

async function rollbackLiveTxt() {
  if (!confirm('确认回滚至上一版 live.txt 并同步更新 test.txt 与 live.m3u？')) return;
  try {
    const res = await apiFetch('/api/admin/live-review/action', { method: 'POST', body: JSON.stringify({ action: 'rollback' }) });
    const data = await res.json();
    if (!res.ok) { showAdminToast(data.error || '回滚失败', 'error', 3000); return; }
    showAdminToast(data.message || '回滚成功', 'ok', 2800);
    loadLiveReview();
  } catch (e) { showAdminToast('网络错误', 'error', 2600); }
}

// ================= 网页在线直播独立管理 =================
let webLiveState = [];
let webLiveMaxChannelsState = 5;

async function loadWebLiveEditor() {
  const box = document.getElementById('webLiveEditorBox');
  if (box) box.innerHTML = '<div class="muted">加载中...</div>';
  try {
    const res = await apiFetch('/api/admin/web-live');
    const data = await res.json();
    if (!data.ok) return;
    webLiveState = Array.isArray(data.groups) ? data.groups : [];
    webLiveMaxChannelsState = Number(data.maxChannels ?? 5);
    const maxInp = document.getElementById('webLiveMaxChannelsInput');
    if (maxInp) {
      maxInp.value = webLiveMaxChannelsState;
      maxInp.oninput = () => {
        webLiveMaxChannelsState = Math.max(1, Math.min(Number(maxInp.value) || 5, 50));
        renderWebLiveEditor();
      };
    }
    renderWebLiveEditor();
  } catch (e) {}
}

function moveWebLiveGroup(gIdx, delta) {
  const target = gIdx + delta;
  if (target < 0 || target >= webLiveState.length) return;
  [webLiveState[gIdx], webLiveState[target]] = [webLiveState[target], webLiveState[gIdx]];
  renderWebLiveEditor();
}

function renderWebLiveEditor() {
  const box = document.getElementById('webLiveEditorBox');
  if (!box) return;
  const maxN = Math.max(1, Math.min(Number(document.getElementById('webLiveMaxChannelsInput')?.value || webLiveMaxChannelsState || 5), 50));
  const totalAll = webLiveState.reduce((a, g) => a + (g.channels || []).length, 0);
  const sumEl = document.getElementById('webLiveTopSummary');
  if (sumEl) {
    sumEl.textContent = `当前库存 ${totalAll} 台 · 前台按此顺序展示 TOP ${Math.min(maxN, totalAll)} 台`;
  }
  if (webLiveState.length === 0) {
    box.innerHTML = '<p class="muted">暂无网页直播频道，请点击「🔄 从工作流增量合并新源」或「+ 新增频道」。</p>';
    return;
  }
  let globalRank = 0;
  box.innerHTML = webLiveState.map((g, gIdx) => `
    <div class="cfg-group-card">
      <div class="cfg-group-head">
        <b>${escapeHtml(g.name)} (${(g.channels || []).length} 台)</b>
        <div class="action-btns">
          <button type="button" class="btn-sm btn-detail" ${gIdx === 0 ? 'disabled' : ''} onclick="moveWebLiveGroup(${gIdx}, -1)">↑ 分组上移</button>
          <button type="button" class="btn-sm btn-detail" ${gIdx >= webLiveState.length - 1 ? 'disabled' : ''} onclick="moveWebLiveGroup(${gIdx}, 1)">↓ 分组下移</button>
        </div>
      </div>
      ${(g.channels || []).map((ch, cIdx) => {
        globalRank++;
        const inTop = globalRank <= maxN;
        const rankPill = inTop
          ? `<span class="plan-cat-badge live">TOP ${globalRank} · 前台展示</span>`
          : `<span class="plan-cat-badge" style="background:rgba(148,163,184,0.14);color:#94a3b8;border:1px solid rgba(148,163,184,0.24);">#${globalRank} 超出上限暂隐藏</span>`;
        return `
        <div class="pricing-row-card" style="background:#131a2a;margin-bottom:8px;${inTop ? 'border-color:rgba(16,185,129,0.45);' : 'opacity:0.72;'}">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
            <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">
              ${rankPill}
              <b>${escapeHtml(ch.name)} <span class="muted">(${(ch.urls || []).length} 条线路)</span></b>
            </div>
            <div class="action-btns" style="flex-wrap:wrap;">
              <button type="button" class="btn-sm btn-approve" ${cIdx === 0 ? 'disabled' : ''} onclick="pinWebLiveChTop(${gIdx}, ${cIdx})">⤒ 置顶</button>
              <button type="button" class="btn-sm btn-detail" ${cIdx === 0 ? 'disabled' : ''} onclick="moveWebLiveCh(${gIdx}, ${cIdx}, -1)">↑ 上移</button>
              <button type="button" class="btn-sm btn-detail" ${cIdx >= (g.channels || []).length - 1 ? 'disabled' : ''} onclick="moveWebLiveCh(${gIdx}, ${cIdx}, 1)">↓ 下移</button>
              <button type="button" class="btn-sm btn-extend" onclick="renameWebLiveCh(${gIdx}, ${cIdx})">改名</button>
              <button type="button" class="btn-sm btn-reject" onclick="deleteWebLiveCh(${gIdx}, ${cIdx})">删除频道</button>
            </div>
          </div>
          <textarea rows="2" style="font-family:monospace;font-size:0.78rem;" onchange="updateWebLiveChUrls(${gIdx}, ${cIdx}, this.value)">${escapeHtml((ch.urls || []).join('\n'))}</textarea>
        </div>`;
      }).join('')}
    </div>
  `).join('');
}

function moveWebLiveCh(gIdx, cIdx, delta) {
  const arr = webLiveState[gIdx]?.channels;
  if (!arr) return;
  const target = cIdx + delta;
  if (target < 0 || target >= arr.length) return;
  [arr[cIdx], arr[target]] = [arr[target], arr[cIdx]];
  renderWebLiveEditor();
}

function pinWebLiveChTop(gIdx, cIdx) {
  const arr = webLiveState[gIdx]?.channels;
  if (!arr || cIdx <= 0 || cIdx >= arr.length) return;
  const [item] = arr.splice(cIdx, 1);
  arr.unshift(item);
  renderWebLiveEditor();
}

function renameWebLiveCh(gIdx, cIdx) {
  const ch = webLiveState[gIdx]?.channels?.[cIdx];
  if (!ch) return;
  const next = prompt('请输入新的频道名称：', ch.name);
  if (!next || !next.trim()) return;
  ch.name = next.trim();
  renderWebLiveEditor();
}

function deleteWebLiveCh(gIdx, cIdx) {
  if (!confirm('确认从网页在线直播中删除该频道？')) return;
  webLiveState[gIdx]?.channels?.splice(cIdx, 1);
  renderWebLiveEditor();
}

function updateWebLiveChUrls(gIdx, cIdx, val) {
  const ch = webLiveState[gIdx]?.channels?.[cIdx];
  if (!ch) return;
  ch.urls = String(val || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
}

function addWebLiveChannelPrompt() {
  const gName = prompt('所属分类（如 央视频道 / 卫视频道）：', '央视频道');
  if (!gName || !gName.trim()) return;
  const chName = prompt('频道名称（如 CCTV-1 综合）：');
  if (!chName || !chName.trim()) return;
  const url = prompt('HTTPS 直播源地址（.m3u8）：');
  if (!url || !url.trim()) return;
  let g = webLiveState.find(x => x.name === gName.trim());
  if (!g) { g = { name: gName.trim(), channels: [] }; webLiveState.push(g); }
  g.channels.push({ name: chName.trim(), urls: [url.trim()] });
  renderWebLiveEditor();
}

async function mergeWebLiveFromWorkflow() {
  const res = await apiFetch('/api/admin/web-live', { method: 'POST', body: JSON.stringify({ mergeFromWorkflow: true }) });
  const data = await res.json();
  if (!res.ok) { showAdminToast(data.error || '合并失败', 'error', 3000); return; }
  webLiveState = data.groups || [];
  renderWebLiveEditor();
  showAdminToast(data.message || '合并成功', 'ok', 2800);
}

async function saveWebLiveEditor() {
  try {
    const maxChannels = Math.max(1, Math.min(Number(document.getElementById('webLiveMaxChannelsInput')?.value || webLiveMaxChannelsState || 5), 50));
    const res = await apiFetch('/api/admin/web-live', { method: 'POST', body: JSON.stringify({ groups: webLiveState, maxChannels }) });
    const data = await res.json();
    if (!res.ok) { showAdminToast(data.error || '保存失败', 'error', 3000); return; }
    webLiveState = data.groups || [];
    if (data.maxChannels !== undefined) webLiveMaxChannelsState = Number(data.maxChannels);
    renderWebLiveEditor();
    showAdminToast(data.message || '网页直播清单已保存！', 'ok', 2800);
  } catch (e) {
    showAdminToast('保存失败：网络错误，请重试', 'error', 3000);
  }
}

async function doCreateUserAdmin() {
  const account = (document.getElementById('cuAccount')?.value || '').trim();
  const password = (document.getElementById('cuPassword')?.value || '').trim();
  const vodDays = Number(document.getElementById('cuVodDays')?.value || 0);
  const liveDays = Number(document.getElementById('cuLiveDays')?.value || 0);
  const adminNote = (document.getElementById('cuNote')?.value || '').trim();
  const vodMaskMode = document.getElementById('cuVodMaskMode')?.value || 'show';
  const hideInList = document.getElementById('cuHideDefault')?.checked ?? true;
  const msg = document.getElementById('cuMsg');
  const resBox = document.getElementById('cuResultBox');
  const copyBtn = document.getElementById('copyCuResultBtn');
  msg.textContent = ''; msg.className = 'msg';
  if (!account) { msg.textContent = '请填写登录账号'; msg.classList.add('error'); return; }
  try {
    const res = await apiFetch('/api/admin/user/create', {
      method: 'POST',
      body: JSON.stringify({ account, password, vodDays, liveDays, adminNote, vodMaskMode, hideInList })
    });
    const data = await res.json();
    if (!res.ok) { msg.textContent = data.error || '创建失败'; msg.classList.add('error'); return; }
    const shareText = `📺 TVBox专属账号\n账号：${data.account}\n密码：${data.password}\n订阅地址：${data.allSubUrl}\n官网：898598.xyz（复制网址到手机浏览器打开）`;
    resBox.textContent = shareText;
    resBox.classList.remove('hidden');
    if (copyBtn) {
      copyBtn.classList.remove('hidden');
      copyBtn.onclick = () => {
        navigator.clipboard?.writeText(shareText);
        showAdminToast('已复制到剪贴板，直接发微信给亲友即可！', 'ok', 2200);
      };
    }
    msg.textContent = '✅ 创建成功！可直接复制上方内容发给亲友';
    msg.classList.add('ok');
    loadUsers();
    loadStats();
  } catch (e) { msg.textContent = '网络错误'; msg.classList.add('error'); }
}

async function loadSurveyStats() {
  try {
    const res = await apiFetch('/api/admin/survey-stats');
    const data = await res.json();
    if (!data.ok) return;
    const st = data.stats || { total: 0, sources: {}, devices: {}, suggestions: [] };
    document.getElementById('surveyStatsSummary').textContent = `累计收到 ${st.total} 份有效渠道问卷`;
    const renderBars = (obj) => {
      const entries = Object.entries(obj || {}).sort((a, b) => b[1] - a[1]);
      if (entries.length === 0) return '<span class="muted">暂无数据</span>';
      const maxV = Math.max(1, ...entries.map(e => e[1]));
      return entries.map(([k, v]) => {
        const pct = Math.round((v / Math.max(1, st.total)) * 100);
        return `<div style="margin-bottom:8px;">
          <div style="display:flex;justify-content:space-between;font-size:0.82rem;"><b>${escapeHtml(k)}</b><span>${v} 人 (${pct}%)</span></div>
          <div style="height:7px;background:#1e293b;border-radius:99px;overflow:hidden;margin-top:3px;"><div style="height:100%;width:${Math.round((v/maxV)*100)}%;background:#3b82f6;"></div></div>
        </div>`;
      }).join('');
    };
    document.getElementById('surveySourcesBox').innerHTML = renderBars(st.sources);
    document.getElementById('surveyDevicesBox').innerHTML = renderBars(st.devices);
    const sugBox = document.getElementById('surveySuggestionsBox');
    sugBox.innerHTML = (st.suggestions || []).length
      ? st.suggestions.map(s => `<div class="mini-row"><span><b>${escapeHtml(s.email)}</b> (${escapeHtml(s.source)}/${escapeHtml(s.device)})：${escapeHtml(s.text)}</span><span class="muted">${formatTime(s.at)}</span></div>`).join('')
      : '<span class="muted">暂无留言</span>';
  } catch (e) {}
}

function toggleGroupbuyRewardFields() {
  const mode = document.getElementById('setGroupbuyRewardType')?.value || 'days_pct';
  document.getElementById('gbDiscountWrap')?.classList.toggle('hidden', mode !== 'discount');
  document.getElementById('gbDaysPctWrap')?.classList.toggle('hidden', mode === 'discount');
}


// ================= 直播源 IP 黑名单管理（防广告源冒充） =================
async function loadLiveIpBlacklist() {
  const tbody = document.getElementById('ipBlTableBody');
  const badge = document.getElementById('ipBlCountBadge');
  try {
    const res = await apiFetch('/api/admin/live-ip-blacklist');
    const data = await res.json();
    if (!data.ok) return;
    const items = data.items || [];
    if (badge) badge.textContent = String(items.length);
    if (!tbody) return;
    if (items.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:#94a3b8;">暂无 IP 黑名单，发现纯广告源可直接在此拉黑或在画面审核点「🚫拉黑IP」</td></tr>';
      return;
    }
    tbody.innerHTML = items.map(it => {
      const safeRule = escapeHtml(it.rule).replace(/'/g, "\\'");
      return `<tr>
        <td><code>${escapeHtml(it.rule)}</code></td>
        <td>${escapeHtml(it.note || '纯广告源')}</td>
        <td>${it.matchCount > 0 ? `<span style="color:#f87171;font-weight:700;">命中 ${it.matchCount} 条</span>` : '<span class="expire-active">已清零</span>'}</td>
        <td>${it.addedAt ? formatTime(it.addedAt) : '-'}</td>
        <td><button type="button" class="btn-sm btn-detail" onclick="removeLiveIpBlacklist('${safeRule}')">解除拉黑</button></td>
      </tr>`;
    }).join('');
  } catch (e) {}
}

async function addLiveIpBlacklist() {
  const raw = (document.getElementById('ipBlInput')?.value || '').trim();
  const note = (document.getElementById('ipBlNoteInput')?.value || '').trim() || '纯广告源冒充';
  const msg = document.getElementById('ipBlMsg');
  if (!raw) {
    showAdminToast('请先输入要拉黑的 IP、网段或广告源网址', 'error', 2400);
    return;
  }
  if (msg) { msg.textContent = '正在拉黑并全库清理...'; msg.className = 'msg'; }
  try {
    const res = await apiFetch('/api/admin/live-ip-blacklist', {
      method: 'POST',
      body: JSON.stringify({ action: 'add', rules: raw, note })
    });
    const data = await res.json();
    if (!res.ok) {
      if (msg) { msg.textContent = data.error || '操作失败'; msg.classList.add('error'); }
      showAdminToast(data.error || '操作失败', 'error', 2800);
      return;
    }
    document.getElementById('ipBlInput').value = '';
    if (msg) { msg.textContent = data.message || '已拉黑并清理'; msg.classList.add('ok'); }
    showAdminToast(data.message || '已拉黑并清理完成', 'ok', 3200);
    loadLiveIpBlacklist();
    loadLiveReview();
  } catch (e) {
    showAdminToast('网络错误', 'error', 2600);
  }
}

async function removeLiveIpBlacklist(rule) {
  if (!confirm(`确认将「${rule}」从直播源 IP 黑名单中移除？`)) return;
  try {
    const res = await apiFetch('/api/admin/live-ip-blacklist', {
      method: 'POST',
      body: JSON.stringify({ action: 'remove', rule })
    });
    const data = await res.json();
    if (!res.ok) { showAdminToast(data.error || '移除失败', 'error', 2600); return; }
    showAdminToast(data.message || '已移除', 'ok', 2200);
    loadLiveIpBlacklist();
  } catch (e) { showAdminToast('网络错误', 'error', 2400); }
}

async function cleanLiveByIpBlacklist() {
  if (!confirm('确认按当前 IP 黑名单重新扫描并清理 live.txt / test.txt / live.m3u / 网页直播中的命中源？')) return;
  try {
    const res = await apiFetch('/api/admin/live-ip-blacklist', {
      method: 'POST',
      body: JSON.stringify({ action: 'clean' })
    });
    const data = await res.json();
    if (!res.ok) { showAdminToast(data.error || '清理失败', 'error', 2800); return; }
    showAdminToast(data.message || '全库清理完成', 'ok', 3200);
    loadLiveIpBlacklist();
    loadLiveReview();
  } catch (e) { showAdminToast('网络错误', 'error', 2400); }
}

async function banIpFromLiveReview(streamUrl, channel) {
  let hostPreview = streamUrl;
  try { hostPreview = new URL(streamUrl).hostname; } catch (e) {}
  const note = prompt(`⚠️ 确认拉黑广告源 IP/主机「${hostPreview}」？
拉黑后将一键清除该 IP 下的全部频道直播源（含网页直播）！

可填写拉黑备注：`, `纯广告源 (${channel})`);
  if (note === null) return;
  try {
    const res = await apiFetch('/api/admin/live-review/action', {
      method: 'POST',
      body: JSON.stringify({ action: 'ban_ip', streamUrl, channel, note: note.trim() })
    });
    const data = await res.json();
    if (!res.ok) { showAdminToast(data.error || '拉黑失败', 'error', 3000); return; }
    showAdminToast(data.message || '已拉黑该 IP 并全库清理！', 'ok', 3400);
    loadLiveReview();
  } catch (e) { showAdminToast('网络错误', 'error', 2600); }
}


function syncCouponsMasterSwitchUI(enabled) {
  const sw = document.getElementById('couponsPanelMasterSwitch');
  if (sw) sw.value = enabled ? 'true' : 'false';
  const sw2 = document.getElementById('couponsMasterEnabled');
  if (sw2) sw2.value = enabled ? 'true' : 'false';
  const tip = document.getElementById('couponsMasterStatusTip');
  if (tip) {
    tip.textContent = enabled
      ? '当前已开启：前台支付弹窗会显示优惠码输入框并支持核销。'
      : '当前已关闭（默认）：前台支付弹窗不展示优惠码输入框，切换后立即生效。';
  }
}

async function toggleCouponsMasterFromPanel(val) {
  const enabled = val === 'true';
  try {
    const res = await apiFetch('/api/admin/coupons/toggle', {
      method: 'POST',
      body: JSON.stringify({ coupons_enabled: enabled })
    });
    const data = await res.json();
    if (!res.ok) {
      showAdminToast(data.error || '切换失败', 'error', 2600);
      return;
    }
    if (typeof pricingState === 'object' && pricingState) pricingState.coupons_enabled = enabled;
    syncCouponsMasterSwitchUI(enabled);
    showAdminToast(data.message || (enabled ? '已开启优惠码' : '已关闭优惠码'), 'ok', 2400);
  } catch (e) {
    showAdminToast('网络错误，请稍后重试', 'error', 2400);
  }
}


async function toggleAdminVipMember(userId, isAdmin) {
  try {
    const res = await apiFetch('/api/admin/user/toggle-admin-vip', {
      method: 'POST',
      body: JSON.stringify({ id: userId, isAdmin })
    });
    const data = await res.json();
    if (!res.ok) { showAdminToast(data.error || '设置失败', 'error', 3000); return; }
    showAdminToast(data.message || '已更新管理员状态', 'ok', 2400);
    loadUsers(document.getElementById('userSearch')?.value.trim() || '');
  } catch (e) {
    showAdminToast('网络错误', 'error', 2400);
  }
}
