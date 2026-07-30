/**
 * admin.js — Admin dashboard logic
 * Art of Living Submission Portal
 *
 * Backend: Turso via secure server API
 * Security: no Firebase client SDK, no direct database token, HttpOnly admin session
 * UI: keeps existing HTML/CSS structure unchanged
 */

'use strict';

/* ─────────────────────────────────────────────
   DOM References
───────────────────────────────────────────── */
const loginView         = document.getElementById('loginView');
const dashboardView     = document.getElementById('dashboardView');
const loginForm         = document.getElementById('loginForm');
const loginBtn          = document.getElementById('loginBtn');
const loginError        = document.getElementById('loginError');
const loginErrorText    = document.getElementById('loginErrorText');
const logoutBtn         = document.getElementById('logoutBtn');
const adminEmailDisplay = document.getElementById('adminEmailDisplay');

const skeletonList      = document.getElementById('skeletonList');
const submissionsList   = document.getElementById('submissionsList');
const emptyState        = document.getElementById('emptyState');
const emptyTitle        = document.getElementById('emptyTitle');
const emptySub          = document.getElementById('emptySub');

const searchInput       = document.getElementById('searchInput');
const searchCount       = document.getElementById('searchCount');

const statTotal         = document.getElementById('statTotal');
const statToday         = document.getElementById('statToday');
const statusPill        = document.getElementById('statusPill');
const toggleBtnText     = document.getElementById('toggleBtnText');
const btnToggleSubmissions = document.getElementById('btnToggleSubmissions');

const detailModal       = document.getElementById('detailModal');
const modalBody         = document.getElementById('modalBody');
const modalActions      = document.getElementById('modalActions');
const modalClose        = document.getElementById('modalClose');

const deleteModal       = document.getElementById('deleteModal');
const confirmPassword   = document.getElementById('confirmPassword');
const confirmPasswordErr= document.getElementById('confirmPassword-error');
const deleteConfirmBtn  = document.getElementById('deleteConfirmBtn');
const deleteCancelBtn   = document.getElementById('deleteCancelBtn');

const btnDownloadExcel  = document.getElementById('btnDownloadExcel');
const btnDeleteAll      = document.getElementById('btnDeleteAll');

const toast             = document.getElementById('toast');
const toastText         = document.getElementById('toastText');
const toastIcon         = document.getElementById('toastIcon');

/* ─────────────────────────────────────────────
   Constants + State
───────────────────────────────────────────── */
const API = {
  login: '/api/admin-login',
  session: '/api/admin-session',
  logout: '/api/admin-logout',
  portal: '/api/portal',
  submissions: '/api/submissions'
};

const AUTO_REFRESH_MS = 5000;

let allSubmissions = [];
let portalOpen = true;
let refreshTimer = null;
let isAuthenticated = false;
let activeModalName = null;

/* ─────────────────────────────────────────────
   Init
───────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', init);

async function init() {
  bindEvents();
  showLoginLoading();

  try {
    const session = await apiRequest(API.session, { method: 'GET' });

    if (session.authenticated) {
      showDashboard(session.admin);
      return;
    }

    showLogin();
  } catch {
    showLogin();
  }
}

function bindEvents() {
  if (loginForm) {
    loginForm.addEventListener('submit', handleLogin);
  }

  if (logoutBtn) {
    logoutBtn.addEventListener('click', handleLogout);
  }

  if (btnToggleSubmissions) {
    btnToggleSubmissions.addEventListener('click', handleToggleSubmissions);
  }

  if (searchInput) {
    searchInput.addEventListener('input', handleSearch);
  }

  if (btnDownloadExcel) {
    btnDownloadExcel.addEventListener('click', handleDownloadExcel);
  }

  if (btnDeleteAll) {
    btnDeleteAll.addEventListener('click', openDeleteModal);
  }

  if (deleteCancelBtn) {
    deleteCancelBtn.addEventListener('click', closeDeleteModal);
  }

  if (deleteConfirmBtn) {
    deleteConfirmBtn.addEventListener('click', handleDeleteAll);
  }

  if (confirmPassword) {
    confirmPassword.addEventListener('input', () => {
      if (confirmPasswordErr) confirmPasswordErr.classList.remove('visible');
    });
  }

  if (modalClose) {
    modalClose.addEventListener('click', closeDetailModal);
  }

  if (detailModal) {
    detailModal.addEventListener('click', event => {
      if (event.target === detailModal) closeDetailModal();
    });
  }

  if (deleteModal) {
    deleteModal.addEventListener('click', event => {
      if (event.target === deleteModal) closeDeleteModal();
    });
  }

  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;

    if (isDetailModalOpen()) {
      closeDetailModal();
      return;
    }

    if (isDeleteModalOpen()) {
      closeDeleteModal();
    }
  });

  window.addEventListener('popstate', () => {
    if (isDetailModalOpen()) {
      closeDetailModal(false);
      return;
    }

    if (isDeleteModalOpen()) {
      closeDeleteModal(false);
    }
  });
}

/* ─────────────────────────────────────────────
   API Helper
───────────────────────────────────────────── */
async function apiRequest(url, options = {}) {
  const response = await fetch(url, {
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(options.headers || {})
    },
    ...options
  });

  let data = null;

  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok || !data || data.ok === false) {
    const message = data?.message || `Request failed with status ${response.status}.`;
    const error = new Error(message);
    error.status = response.status;
    error.data = data;
    throw error;
  }

  return data;
}

/* ─────────────────────────────────────────────
   Auth
───────────────────────────────────────────── */
async function handleLogin(event) {
  event.preventDefault();

  hideLoginError();

  const email = getValue('adminEmail').toLowerCase();
  const password = getRawValue('adminPassword');

  if (!email || !password) {
    showLoginError('Please enter both email and password.');
    return;
  }

  setLoginLoading(true);

  try {
    const result = await apiRequest(API.login, {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });

    setLoginLoading(false);
    showDashboard(result.admin);
  } catch (error) {
    setLoginLoading(false);
    showLoginError(error.message || 'Login failed. Please try again.');
  }
}

async function handleLogout() {
  stopAutoRefresh();
  closeAnyOpenModal(false);

  try {
    await apiRequest(API.logout, {
      method: 'POST',
      body: JSON.stringify({})
    });
  } catch (error) {
    console.warn('Logout request failed:', error);
  }

  allSubmissions = [];
  isAuthenticated = false;
  showLogin();
}

function showDashboard(admin) {
  isAuthenticated = true;

  if (loginView) loginView.style.display = 'none';
  if (dashboardView) dashboardView.style.display = 'block';

  if (adminEmailDisplay) {
    adminEmailDisplay.textContent = admin?.email || 'Admin';
  }

  loadDashboardData();
  startAutoRefresh();
}

function showLogin() {
  isAuthenticated = false;
  stopAutoRefresh();
  closeAnyOpenModal(false);

  if (dashboardView) dashboardView.style.display = 'none';
  if (loginView) loginView.style.display = 'flex';

  setLoginLoading(false);
}

function showLoginLoading() {
  if (dashboardView) dashboardView.style.display = 'none';
  if (loginView) loginView.style.display = 'flex';

  hideLoginError();
  setLoginLoading(false);
}

function setLoginLoading(loading) {
  if (!loginBtn) return;

  loginBtn.disabled = Boolean(loading);
  loginBtn.classList.toggle('loading', Boolean(loading));
}

function showLoginError(message) {
  if (!loginError || !loginErrorText) return;

  loginErrorText.textContent = message;
  loginError.classList.add('visible');
}

function hideLoginError() {
  if (loginError) loginError.classList.remove('visible');
}

/* ─────────────────────────────────────────────
   Dashboard Loading
───────────────────────────────────────────── */
let lastDashboardFingerprint = '';

function getDashboardFingerprint(portalState, submissions) {
  return JSON.stringify({
    portalOpen: portalState,
    submissions: submissions.map(item => ({
      id: item.id,
      submissionNo: item.submissionNo,
      updatedAt: item.updatedAt || item.updated_at || '',
      createdAt: item.createdAt || item.created_at || ''
    }))
  });
}

async function loadDashboardData({ silent = false } = {}) {
  if (!isAuthenticated) return;

  if (!silent && !allSubmissions.length) {
    showSkeleton();
  }

  try {
    const [portalData, submissionData] = await Promise.all([
      apiRequest(API.portal, { method: 'GET' }),
      apiRequest(API.submissions, { method: 'GET' })
    ]);

    const nextPortalOpen = portalData.submissionsOpen !== false;
    const nextSubmissions = normalizeSubmissions(submissionData.submissions);

    const nextFingerprint = getDashboardFingerprint(nextPortalOpen, nextSubmissions);

    if (silent && nextFingerprint === lastDashboardFingerprint) {
      return;
    }

    lastDashboardFingerprint = nextFingerprint;
    portalOpen = nextPortalOpen;
    allSubmissions = nextSubmissions;

    updatePortalStatusUI();
    updateStats();

    if (typeof bulkDeleteState !== 'undefined' && bulkDeleteState.enabled) {
      setupBulkSelectableCards();
      updateBulkDeleteUI();
      return;
    }

    renderSubmissions(getFilteredSubmissions());
  } catch (error) {
    console.error('Dashboard load error:', error);

    if (error.status === 401) {
      showToast('Admin session expired. Please login again.', 'error');
      showLogin();
      return;
    }

    if (!silent) {
      hideSkeleton();
      showToast(error.message || 'Failed to load submissions.', 'error');
    }
  }
}
function startAutoRefresh() {
  stopAutoRefresh();

  refreshTimer = setInterval(() => {
    loadDashboardData({ silent: true });
  }, AUTO_REFRESH_MS);
}

function stopAutoRefresh() {
  if (refreshTimer) {
    clearInterval(refreshTimer);
    refreshTimer = null;
  }
}

function showSkeleton() {
  if (skeletonList) skeletonList.style.display = 'flex';
  if (submissionsList) submissionsList.style.display = 'none';
  if (emptyState) emptyState.style.display = 'none';
}

function hideSkeleton() {
  if (skeletonList) skeletonList.style.display = 'none';
}

/* ─────────────────────────────────────────────
   Normalize API Data
───────────────────────────────────────────── */
function normalizeSubmissions(items) {
  if (!Array.isArray(items)) return [];

  return items.map(submission => {
    const members = Array.isArray(submission.members)
      ? submission.members
      : Array.isArray(submission.groupMembers)
        ? submission.groupMembers
        : [];

    const normalizedMembers = members.map(member => ({
      ...member,
      id: member.id || '',
      submissionId: member.submissionId || member.submission_id || '',
      memberOrder: member.memberOrder || member.member_order || member.order || '',
      order: member.order || member.memberOrder || member.member_order || '',
      fullName: member.fullName || member.full_name || '',
      studentId: member.studentId || member.student_id || '',
      registrationNumber: member.registrationNumber || member.registration_number || '',
      department: member.department || '',
      batch: member.batch || ''
    }));

    return {
      ...submission,
      id: submission.id || '',
      submissionNo: submission.submissionNo || submission.submission_no || '',
      submissionType: submission.submissionType || submission.submission_type || '',
      fullName: submission.fullName || submission.full_name || '',
      studentId: submission.studentId || submission.student_id || '',
      registrationNumber: submission.registrationNumber || submission.registration_number || '',
      department: submission.department || '',
      batch: submission.batch || '',
      workTitle: submission.workTitle || submission.work_title || '',
      submissionLink: submission.submissionLink || submission.submission_link || '',
      fileUrl: submission.fileUrl || submission.file_url || '',
      fileName: submission.fileName || submission.file_name || '',
      fileType: submission.fileType || submission.file_type || '',
      fileSize: Number(submission.fileSize || submission.file_size || 0),
      createdAt: submission.createdAt || submission.created_at || '',
      updatedAt: submission.updatedAt || submission.updated_at || '',
      members: normalizedMembers,
      groupMembers: normalizedMembers
    };
  });
}

/* ─────────────────────────────────────────────
   Portal Status
───────────────────────────────────────────── */
function updatePortalStatusUI() {
  if (!statusPill || !toggleBtnText || !btnToggleSubmissions) return;

  if (portalOpen) {
    statusPill.className = 'status-pill status-open';
    statusPill.innerHTML = '<span class="status-dot"></span> Open';
    toggleBtnText.textContent = 'Stop Submissions';
    btnToggleSubmissions.className = 'btn-control btn-control-warning';
  } else {
    statusPill.className = 'status-pill status-closed';
    statusPill.innerHTML = '<span class="status-dot"></span> Closed';
    toggleBtnText.textContent = 'Resume Submissions';
    btnToggleSubmissions.className = 'btn-control btn-control-success';
  }
}

async function handleToggleSubmissions() {
  const nextState = !portalOpen;

  if (btnToggleSubmissions) {
    btnToggleSubmissions.disabled = true;
  }

  try {
    const result = await apiRequest(API.portal, {
      method: 'PATCH',
      body: JSON.stringify({ submissionsOpen: nextState })
    });

    portalOpen = result.submissionsOpen !== false;
    updatePortalStatusUI();

    showToast(
      portalOpen ? 'Submissions resumed.' : 'Submissions stopped.',
      portalOpen ? 'success' : 'default'
    );
  } catch (error) {
    console.error('Portal toggle error:', error);

    if (error.status === 401) {
      showToast('Admin session expired. Please login again.', 'error');
      showLogin();
      return;
    }

    showToast(error.message || 'Failed to update portal status.', 'error');
  } finally {
    if (btnToggleSubmissions) {
      btnToggleSubmissions.disabled = false;
    }
  }
}

/* ─────────────────────────────────────────────
   Stats
───────────────────────────────────────────── */
function updateStats() {
  if (statTotal) {
    statTotal.textContent = String(allSubmissions.length);
  }

  if (statToday) {
    statToday.textContent = String(countTodaySubmissions());
  }
}

function countTodaySubmissions() {
  const now = new Date();

  return allSubmissions.filter(submission => {
    const createdAt = parseDate(submission.createdAt);
    if (!createdAt) return false;

    return (
      createdAt.getFullYear() === now.getFullYear() &&
      createdAt.getMonth() === now.getMonth() &&
      createdAt.getDate() === now.getDate()
    );
  }).length;
}

/* ─────────────────────────────────────────────
   Render Submissions
───────────────────────────────────────────── */
function renderSubmissions(submissions) {
  hideSkeleton();

  if (!Array.isArray(submissions) || submissions.length === 0) {
    showEmptyState();
    return;
  }

  if (emptyState) emptyState.style.display = 'none';

  if (submissionsList) {
    submissionsList.style.display = 'flex';
    submissionsList.innerHTML = '';
  }

  if (searchCount) {
    searchCount.textContent = `${submissions.length} result${submissions.length !== 1 ? 's' : ''}`;
  }

  const fragment = document.createDocumentFragment();

  submissions.forEach(submission => {
    fragment.appendChild(createCard(submission));
  });

  if (submissionsList) {
    submissionsList.appendChild(fragment);
  }
}

function showEmptyState() {
  if (submissionsList) {
    submissionsList.style.display = 'none';
    submissionsList.innerHTML = '';
  }

  if (emptyState) emptyState.style.display = 'block';

  const query = getSearchQuery();

  if (query) {
    if (emptyTitle) emptyTitle.textContent = 'No results found';
    if (emptySub) emptySub.textContent = `No submissions match "${query}".`;
    if (searchCount) searchCount.textContent = '0 results';
  } else {
    if (emptyTitle) emptyTitle.textContent = 'No submissions yet';
    if (emptySub) emptySub.textContent = 'Student submissions will appear here once they are received.';
    if (searchCount) searchCount.textContent = '';
  }
}

function createCard(submission) {
  const name = getDisplayName(submission);
  const initials = getInitials(name);
  const studentId = getDisplayStudentId(submission);
  const department = getDisplayDepartment(submission);
  const time = formatTime(parseDate(submission.createdAt));

  const card = document.createElement('div');
  card.className = 'sub-card animate-fade';

  card.innerHTML = `
    <div class="sub-card-avatar" aria-hidden="true">${escHtml(initials)}</div>

    <div class="sub-card-info">
      <div class="sub-card-name">${escHtml(name)}</div>

      <div class="sub-card-meta">
        <span class="sub-card-meta-item">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>
          ${escHtml(studentId)}
        </span>

        <span class="sub-card-badge">${escHtml(department)}</span>
        <span class="sub-card-time">${escHtml(time)}</span>
      </div>
    </div>

    <div class="sub-card-action">
      <button class="btn-view" type="button" data-id="${escAttr(submission.id)}" aria-label="View details for ${escAttr(name)}">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
        View
      </button>
    </div>
  `;

  const button = card.querySelector('.btn-view');
  if (button) {
    button.addEventListener('click', () => openDetailModal(submission));
  }

  return card;
}

/* ─────────────────────────────────────────────
   Detail Modal
───────────────────────────────────────────── */
function openDetailModal(submission) {
  if (!detailModal || !modalBody || !modalActions) return;

  const isGroup = submission.submissionType === 'group';
  const members = Array.isArray(submission.members) ? submission.members : [];
  const createdAt = parseDate(submission.createdAt);
  const submittedTime = createdAt ? createdAt.toLocaleString() : '—';

  modalBody.innerHTML = `
    ${detailRow('Submission No', submission.submissionNo || '—')}
    ${detailRow('Submission Type', isGroup ? 'Group Submission' : 'Individual Submission')}

    ${isGroup ? renderMembersDetails(members) : renderIndividualDetails(submission)}

    ${detailRow('Work Title', submission.workTitle || '—')}
    ${detailRow('Submission Time', submittedTime)}
    ${detailLinkRow('Submitted Link', submission.submissionLink)}
    ${detailFileRow(submission)}
  `;

  modalActions.innerHTML = submission.fileUrl
    ? `
      <a class="btn btn-primary btn-sm" href="${escAttr(safeUrl(submission.fileUrl))}" target="_blank" rel="noopener noreferrer" download>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
        Download File
      </a>
    `
    : '';

  detailModal.classList.add('open');
  document.body.style.overflow = 'hidden';

  pushModalHistory('detail');
}

function renderIndividualDetails(submission) {
  return [
    detailRow('Full Name', submission.fullName || '—'),
    detailRow('Student ID', submission.studentId || '—'),
    detailRow('Registration Number', submission.registrationNumber || '—'),
    detailRow('Department', submission.department || '—'),
    detailRow('Batch', submission.batch || '—')
  ].join('');
}

function renderMembersDetails(members) {
  if (!members.length) {
    return detailRow('Group Members', 'No member data found');
  }

  return `
    <div class="detail-row">
      <span class="detail-label">Group Members</span>
      <span class="detail-value">
        ${members.map(member => `
          <div style="padding:12px 0;border-bottom:1px solid var(--border-color);">
            <strong>Member ${escHtml(getMemberOrder(member))}</strong><br>
            Name: ${escHtml(member.fullName || '—')}<br>
            Student ID: ${escHtml(member.studentId || '—')}<br>
            Registration: ${escHtml(member.registrationNumber || '—')}<br>
            Department: ${escHtml(member.department || '—')}<br>
            Batch: ${escHtml(member.batch || '—')}
          </div>
        `).join('')}
      </span>
    </div>
  `;
}

function detailRow(label, value) {
  return `
    <div class="detail-row">
      <span class="detail-label">${escHtml(label)}</span>
      <span class="detail-value">${escHtml(value)}</span>
    </div>
  `;
}

function detailLinkRow(label, url) {
  const cleanUrl = safeUrl(url);

  return `
    <div class="detail-row">
      <span class="detail-label">${escHtml(label)}</span>
      <span class="detail-value">
        ${cleanUrl
          ? `
            <a class="detail-link" href="${escAttr(cleanUrl)}" target="_blank" rel="noopener noreferrer">
              ${escHtml(cleanUrl)}
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
            </a>
          `
          : '<span style="color:var(--text-muted)">Not provided</span>'}
      </span>
    </div>
  `;
}

function detailFileRow(submission) {
  const cleanUrl = safeUrl(submission.fileUrl);
  const fileName = submission.fileName || 'Download File';
  const fileSize = formatFileSize(submission.fileSize);

  return `
    <div class="detail-row">
      <span class="detail-label">Uploaded File</span>
      <span class="detail-value">
        ${cleanUrl
          ? `
            <a class="detail-link" href="${escAttr(cleanUrl)}" target="_blank" rel="noopener noreferrer">
              ${escHtml(fileName)}
              ${fileSize ? `(${escHtml(fileSize)})` : ''}
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            </a>
          `
          : submission.fileName
            ? `${escHtml(fileName)} ${fileSize ? `(${escHtml(fileSize)})` : ''}`
            : '<span style="color:var(--text-muted)">No file uploaded</span>'}
      </span>
    </div>
  `;
}

function closeDetailModal(updateHistory = true) {
  if (!detailModal) return;

  detailModal.classList.remove('open');
  document.body.style.overflow = '';

  if (activeModalName === 'detail') {
    activeModalName = null;
  }

  if (updateHistory && history.state?.modal) {
    history.back();
  }
}

function isDetailModalOpen() {
  return Boolean(detailModal?.classList.contains('open'));
}

/* ─────────────────────────────────────────────
   Search
───────────────────────────────────────────── */
function handleSearch() {
  renderSubmissions(getFilteredSubmissions());
}

function getFilteredSubmissions() {
  const query = getSearchQuery();

  if (!query) {
    return allSubmissions;
  }

  return allSubmissions.filter(submission => {
    const searchable = [
      submission.submissionNo,
      submission.submissionType,
      submission.fullName,
      submission.studentId,
      submission.registrationNumber,
      submission.department,
      submission.batch,
      submission.workTitle,
      submission.submissionLink,
      submission.fileName,
      ...(Array.isArray(submission.members)
        ? submission.members.flatMap(member => [
            member.fullName,
            member.studentId,
            member.registrationNumber,
            member.department,
            member.batch
          ])
        : [])
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    return searchable.includes(query);
  });
}

function getSearchQuery() {
  return String(searchInput?.value || '').trim().toLowerCase();
}

/* ─────────────────────────────────────────────
   Excel Export
───────────────────────────────────────────── */
function handleDownloadExcel() {
  if (!Array.isArray(allSubmissions) || allSubmissions.length === 0) {
    showToast('No submissions to export.', 'default');
    return;
  }

  if (!window.XLSX) {
    showToast('Excel library not loaded.', 'error');
    return;
  }

  const rows = buildExcelRows(allSubmissions);
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();

  XLSX.utils.book_append_sheet(workbook, worksheet, 'Submissions');

  worksheet['!cols'] = [
    { wch: 20 },
    { wch: 18 },
    { wch: 12 },
    { wch: 28 },
    { wch: 16 },
    { wch: 24 },
    { wch: 20 },
    { wch: 14 },
    { wch: 38 },
    { wch: 60 },
    { wch: 20 },
    { wch: 35 },
    { wch: 20 },
    { wch: 24 }
  ];

  XLSX.writeFile(workbook, `AOL_Submissions_${formatExcelDate()}.xlsx`);
  showToast('Excel file downloaded.', 'success');
}

function buildExcelRows(submissions) {
  const rows = [];

  submissions.forEach(submission => {
    const isGroup = submission.submissionType === 'group';
    const createdAt = parseDate(submission.createdAt);
    const submittedTime = createdAt ? createdAt.toLocaleString() : '';

    if (isGroup && Array.isArray(submission.members) && submission.members.length > 0) {
      submission.members.forEach(member => {
        rows.push({
          'Submission No': submission.submissionNo || '',
          'Submission Type': 'Group',
          'Member No': getMemberOrder(member),
          'Full Name': member.fullName || '',
          'Student ID': member.studentId || '',
          'Registration Number': member.registrationNumber || '',
          'Department': member.department || '',
          'Batch': member.batch || '',
          'Work Title': submission.workTitle || '',
          'Submitted Link': submission.submissionLink || '',
          'File Name': submission.fileName || '',
          'File URL': submission.fileUrl || '',
          'File Size': formatFileSize(submission.fileSize),
          'Submission Time': submittedTime
        });
      });

      return;
    }

    rows.push({
      'Submission No': submission.submissionNo || '',
      'Submission Type': 'Individual',
      'Member No': '',
      'Full Name': submission.fullName || '',
      'Student ID': submission.studentId || '',
      'Registration Number': submission.registrationNumber || '',
      'Department': submission.department || '',
      'Batch': submission.batch || '',
      'Work Title': submission.workTitle || '',
      'Submitted Link': submission.submissionLink || '',
      'File Name': submission.fileName || '',
      'File URL': submission.fileUrl || '',
      'File Size': formatFileSize(submission.fileSize),
      'Submission Time': submittedTime
    });
  });

  return rows;
}

function formatExcelDate() {
  const date = new Date();

  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')
  ].join('-');
}

/* ─────────────────────────────────────────────
   Delete All
───────────────────────────────────────────── */
function openDeleteModal() {
  if (!deleteModal) return;

  if (confirmPassword) confirmPassword.value = '';
  if (confirmPasswordErr) confirmPasswordErr.classList.remove('visible');

  deleteModal.classList.add('open');
  document.body.style.overflow = 'hidden';

  pushModalHistory('delete');

  setTimeout(() => {
    if (confirmPassword) confirmPassword.focus();
  }, 100);
}

function closeDeleteModal(updateHistory = true) {
  if (!deleteModal) return;

  deleteModal.classList.remove('open');
  document.body.style.overflow = '';

  if (activeModalName === 'delete') {
    activeModalName = null;
  }

  if (updateHistory && history.state?.modal) {
    history.back();
  }
}

function isDeleteModalOpen() {
  return Boolean(deleteModal?.classList.contains('open'));
}

async function handleDeleteAll() {
  const password = getRawValue('confirmPassword');

  if (!password) {
    if (confirmPasswordErr) confirmPasswordErr.classList.add('visible');
    return;
  }

  if (deleteConfirmBtn) {
    deleteConfirmBtn.disabled = true;
    deleteConfirmBtn.textContent = 'Deleting...';
  }

  try {
    await apiRequest(API.submissions, {
      method: 'DELETE',
      body: JSON.stringify({ password })
    });

    allSubmissions = [];
    updateStats();
    renderSubmissions([]);
    closeDeleteModal();

    showToast('All submissions deleted from database.', 'success');
  } catch (error) {
    console.error('Delete all error:', error);

    if (error.status === 401) {
      showToast('Admin session expired. Please login again.', 'error');
      showLogin();
      return;
    }

    if (error.status === 403) {
      if (confirmPasswordErr) confirmPasswordErr.classList.add('visible');
      showToast('Invalid admin password.', 'error');
      return;
    }

    showToast(error.message || 'Deletion failed. Try again.', 'error');
  } finally {
    if (deleteConfirmBtn) {
      deleteConfirmBtn.disabled = false;
      deleteConfirmBtn.textContent = 'Delete Everything';
    }
  }
}

/* ─────────────────────────────────────────────
   Toast
───────────────────────────────────────────── */
let toastTimeout = null;

function showToast(message, type = 'default') {
  if (!toast || !toastText || !toastIcon) return;

  clearTimeout(toastTimeout);

  toastText.textContent = message;
  toast.className = 'toast';

  if (type === 'success') toast.classList.add('toast-success');
  if (type === 'error') toast.classList.add('toast-error');

  if (type === 'error') {
    toastIcon.innerHTML = '<circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>';
  } else {
    toastIcon.innerHTML = '<path d="M22 11.08V12a10 10 0 11-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>';
  }

  requestAnimationFrame(() => {
    toast.classList.add('visible');
  });

  toastTimeout = setTimeout(() => {
    toast.classList.remove('visible');
  }, 3500);
}

/* ─────────────────────────────────────────────
   Modal History / Mobile Back Button
───────────────────────────────────────────── */
function pushModalHistory(modalName) {
  activeModalName = modalName;

  if (history.state?.modal) return;

  history.pushState({ modal: modalName }, '');
}

function closeAnyOpenModal(updateHistory = false) {
  if (isDetailModalOpen()) {
    closeDetailModal(updateHistory);
  }

  if (isDeleteModalOpen()) {
    closeDeleteModal(updateHistory);
  }

  document.body.style.overflow = '';
  activeModalName = null;
}

/* ─────────────────────────────────────────────
   Display Helpers
───────────────────────────────────────────── */
function getDisplayName(submission) {
  if (submission.submissionType === 'group') {
    const members = Array.isArray(submission.members) ? submission.members : [];

    if (members.length > 0) {
      const names = members
        .map(member => member.fullName)
        .filter(Boolean);

      return names.slice(0, 2).join(', ') + (names.length > 2 ? ` +${names.length - 2}` : '');
    }
  }

  return submission.fullName || '—';
}

function getDisplayStudentId(submission) {
  if (submission.submissionType === 'group') {
    const members = Array.isArray(submission.members) ? submission.members : [];

    if (members.length > 0) {
      const ids = members
        .map(member => member.studentId)
        .filter(Boolean);

      return ids.slice(0, 2).join(', ') + (ids.length > 2 ? ` +${ids.length - 2}` : '');
    }
  }

  return submission.studentId || '—';
}

function getDisplayDepartment(submission) {
  if (submission.submissionType === 'group') {
    const members = Array.isArray(submission.members) ? submission.members : [];

    if (members.length > 0) {
      const departments = [...new Set(members.map(member => member.department).filter(Boolean))];

      return departments.slice(0, 2).join(', ') + (departments.length > 2 ? ` +${departments.length - 2}` : '');
    }
  }

  return submission.department || '—';
}

function getInitials(name) {
  return String(name || '?')
    .split(/[,\s]+/)
    .filter(Boolean)
    .map(part => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || '?';
}

function getMemberOrder(member) {
  return member.memberOrder || member.order || member.member_order || '';
}

function formatTime(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '—';

  const now = new Date();
  const diff = now.getTime() - date.getTime();

  if (diff < 0) return 'Just now';

  const mins = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);

  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  if (hours < 24) return `${hours}h ago`;
  if (days < 7) return `${days}d ago`;

  return date.toLocaleDateString();
}

function parseDate(value) {
  if (!value) return null;

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatFileSize(bytes) {
  const size = Number(bytes || 0);

  if (!Number.isFinite(size) || size <= 0) return '';

  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;

  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

function safeUrl(value) {
  const raw = String(value || '').trim();

  if (!raw) return '';

  try {
    const url = new URL(raw);

    if (!['http:', 'https:'].includes(url.protocol)) {
      return '';
    }

    return url.toString();
  } catch {
    return '';
  }
}

function escHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function escAttr(value) {
  return escHtml(value).replace(/`/g, '&#096;');
}

function getValue(id) {
  const element = document.getElementById(id);
  return String(element?.value || '').trim();
}

function getRawValue(id) {
  const element = document.getElementById(id);
  return String(element?.value || '');
}


/* ─────────────────────────────────────────────
   Bulk Select + Delete Selected
   Clean final version
   - Long press card to enter selection mode
   - After selection mode, click card to mark/unmark
   - Uses existing Delete All modal UI
───────────────────────────────────────────── */
const bulkDeleteState = {
  enabled: false,
  ids: new Set(),
  pressTimer: null,
  pointerDownCard: null,
  suppressNextClick: false,
  modalMode: 'all',
  pendingIds: []
};

let btnDeleteSelected = null;

document.addEventListener('DOMContentLoaded', () => {
  initBulkDeleteFeature();
});

function initBulkDeleteFeature() {
  injectBulkDeleteStyles();
  ensureDeleteSelectedButton();
  bindBulkDeleteModalInterceptors();

  if (typeof renderSubmissions === 'function' && !renderSubmissions.__bulkWrapped) {
    const originalRenderSubmissions = renderSubmissions;

    renderSubmissions = function wrappedRenderSubmissions(submissions) {
      originalRenderSubmissions(submissions);
      setupBulkSelectableCards();
      updateBulkDeleteUI();
    };

    renderSubmissions.__bulkWrapped = true;
  }

  setupBulkSelectableCards();
  updateBulkDeleteUI();

  setInterval(() => {
    setupBulkSelectableCards();
    updateBulkDeleteUI();
  }, 3000);
}

function injectBulkDeleteStyles() {
  if (document.getElementById('bulkDeleteStyles')) return;

  const style = document.createElement('style');
  style.id = 'bulkDeleteStyles';

  style.textContent = `
    .sub-card {
      position: relative;
      user-select: none;
      -webkit-user-select: none;
      transition: border-color .18s ease, background .18s ease, box-shadow .18s ease;
    }

    .sub-card.bulk-selectable {
      cursor: pointer;
    }

    .sub-card.bulk-selected {
      border-color: #3f51e8 !important;
      background: rgba(63, 81, 232, 0.055) !important;
      box-shadow: 0 12px 35px rgba(63, 81, 232, 0.14) !important;
    }

    .bulk-check {
      position: absolute;
      top: 14px;
      left: 14px;
      width: 24px;
      height: 24px;
      border: 2px solid #c7cce0;
      border-radius: 999px;
      background: #ffffff;
      display: none;
      align-items: center;
      justify-content: center;
      z-index: 20;
      font-size: 14px;
      font-weight: 900;
      color: #ffffff;
      box-shadow: 0 6px 18px rgba(0,0,0,.12);
      pointer-events: none;
    }

    .bulk-selection-mode .bulk-check {
      display: flex;
    }

    .sub-card.bulk-selected .bulk-check {
      background: #3f51e8;
      border-color: #3f51e8;
    }

    .sub-card.bulk-selected .bulk-check::after {
      content: "✓";
    }

    .bulk-selection-mode .sub-card .btn-view {
      pointer-events: none;
      opacity: .55;
    }

    .btn-delete-selected {
      display: none;
      align-items: center;
      gap: 8px;
      border: 1px solid #fecaca;
      background: #fff1f2;
      color: #dc2626;
    }

    .btn-delete-selected.visible {
      display: inline-flex;
    }
  `;

  document.head.appendChild(style);
}

function ensureDeleteSelectedButton() {
  if (btnDeleteSelected) return;

  const actionsArea =
    document.querySelector('.actions') ||
    document.querySelector('.actions-row') ||
    document.querySelector('.control-actions') ||
    btnDeleteAll?.parentElement;

  if (!actionsArea) return;

  btnDeleteSelected = document.createElement('button');
  btnDeleteSelected.type = 'button';
  btnDeleteSelected.className = 'btn-control btn-delete-selected';
  btnDeleteSelected.innerHTML = getDeleteSelectedButtonHtml(0);
  btnDeleteSelected.addEventListener('click', handleDeleteSelected);

  if (btnDeleteAll && btnDeleteAll.parentElement) {
    btnDeleteAll.parentElement.insertBefore(btnDeleteSelected, btnDeleteAll);
  } else {
    actionsArea.appendChild(btnDeleteSelected);
  }
}

function getTrashIconSvg() {
  return `
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <polyline points="3 6 5 6 21 6"></polyline>
      <path d="M19 6l-1 14H6L5 6"></path>
      <path d="M10 11v6"></path>
      <path d="M14 11v6"></path>
      <path d="M9 6V4h6v2"></path>
    </svg>
  `;
}

function getDeleteSelectedButtonHtml(count) {
  return `
    ${getTrashIconSvg()}
    Delete Selected${count ? ` (${count})` : ''}
  `;
}

function setupBulkSelectableCards() {
  if (!submissionsList) return;

  const cards = submissionsList.querySelectorAll('.sub-card');

  cards.forEach(card => {
    const id = getSubmissionIdFromCard(card);

    if (!id) return;

    card.dataset.submissionId = id;
    card.classList.add('bulk-selectable');

    if (!card.querySelector('.bulk-check')) {
      const check = document.createElement('span');
      check.className = 'bulk-check';
      check.setAttribute('aria-hidden', 'true');
      card.appendChild(check);
    }

    if (card.dataset.bulkReady !== '1') {
      card.dataset.bulkReady = '1';

      card.addEventListener('pointerdown', handleBulkPointerDown);
      card.addEventListener('pointerup', handleBulkPointerUp);
      card.addEventListener('pointercancel', handleBulkPointerCancel);
      card.addEventListener('pointerleave', handleBulkPointerCancel);

      card.addEventListener('click', handleBulkCardClick, true);
      card.addEventListener('contextmenu', event => {
        if (!bulkDeleteState.enabled) return;
        event.preventDefault();
      });
    }

    syncCardSelectionUI(card);
  });
}

function getSubmissionIdFromCard(card) {
  if (!card) return '';

  const existingId = card.dataset.submissionId;
  if (existingId) return existingId;

  const viewButton = card.querySelector('.btn-view');
  const buttonId = viewButton?.dataset?.id;

  if (buttonId) return buttonId;

  return '';
}

function handleBulkPointerDown(event) {
  const card = event.currentTarget;

  if (!card || !card.classList.contains('sub-card')) return;
  if (event.target.closest('input, select, textarea, a')) return;

  if (event.pointerType === 'mouse' && event.button !== 0) return;

  clearBulkPressTimer();

  bulkDeleteState.pointerDownCard = card;

  bulkDeleteState.pressTimer = setTimeout(() => {
    const id = getSubmissionIdFromCard(card);
    if (!id) return;

    bulkDeleteState.enabled = true;
    bulkDeleteState.suppressNextClick = true;

    bulkDeleteState.ids.add(id);

    updateBulkDeleteUI();

    try {
      if (navigator.vibrate) navigator.vibrate(20);
    } catch {}
  }, 450);
}

function handleBulkPointerUp(event) {
  const card = event.currentTarget;

  clearBulkPressTimer();

  if (!card) return;

  if (bulkDeleteState.enabled && bulkDeleteState.pointerDownCard === card) {
    event.preventDefault();
  }

  bulkDeleteState.pointerDownCard = null;
}

function handleBulkPointerCancel() {
  clearBulkPressTimer();
  bulkDeleteState.pointerDownCard = null;
}

function handleBulkCardClick(event) {
  const card = event.currentTarget;
  const id = getSubmissionIdFromCard(card);

  if (!id) return;

  if (bulkDeleteState.suppressNextClick) {
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();

    bulkDeleteState.suppressNextClick = false;
    return;
  }

  const isViewButton = Boolean(event.target.closest('.btn-view'));

  if (!bulkDeleteState.enabled && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    event.stopPropagation();

    bulkDeleteState.enabled = true;
    toggleBulkSelected(id, true);
    return;
  }

  if (!bulkDeleteState.enabled) return;

  event.preventDefault();
  event.stopPropagation();

  if (isViewButton) {
    event.stopImmediatePropagation();
  }

  toggleBulkSelected(id);
}

function clearBulkPressTimer() {
  if (bulkDeleteState.pressTimer) {
    clearTimeout(bulkDeleteState.pressTimer);
    bulkDeleteState.pressTimer = null;
  }
}

function toggleBulkSelected(id, forceSelected = null) {
  if (!id) return;

  if (forceSelected === true) {
    bulkDeleteState.ids.add(id);
  } else if (forceSelected === false) {
    bulkDeleteState.ids.delete(id);
  } else if (bulkDeleteState.ids.has(id)) {
    bulkDeleteState.ids.delete(id);
  } else {
    bulkDeleteState.ids.add(id);
  }

  if (bulkDeleteState.ids.size === 0) {
    bulkDeleteState.enabled = false;
  }

  updateBulkDeleteUI();
}

function updateBulkDeleteUI() {
  ensureDeleteSelectedButton();

  document.body.classList.toggle('bulk-selection-mode', bulkDeleteState.enabled);

  if (btnDeleteSelected) {
    const count = bulkDeleteState.ids.size;
    btnDeleteSelected.classList.toggle('visible', count > 0);
    btnDeleteSelected.innerHTML = getDeleteSelectedButtonHtml(count);
  }

  document.querySelectorAll('.sub-card[data-submission-id]').forEach(syncCardSelectionUI);
}

function syncCardSelectionUI(card) {
  const id = getSubmissionIdFromCard(card);
  const selected = bulkDeleteState.ids.has(id);

  card.classList.toggle('bulk-selected', selected);
}

function clearBulkSelection() {
  bulkDeleteState.enabled = false;
  bulkDeleteState.ids.clear();
  bulkDeleteState.pendingIds = [];
  bulkDeleteState.modalMode = 'all';
  updateBulkDeleteUI();
}

/* ─────────────────────────────────────────────
   Existing Delete Modal Integration
───────────────────────────────────────────── */
function bindBulkDeleteModalInterceptors() {
  if (deleteConfirmBtn && deleteConfirmBtn.dataset.bulkSelectedCapture !== '1') {
    deleteConfirmBtn.dataset.bulkSelectedCapture = '1';

    deleteConfirmBtn.addEventListener('click', event => {
      if (bulkDeleteState.modalMode !== 'selected') return;

      event.preventDefault();
      event.stopImmediatePropagation();

      handleSelectedDeleteConfirm();
    }, true);
  }

  if (btnDeleteAll && btnDeleteAll.dataset.bulkAllReset !== '1') {
    btnDeleteAll.dataset.bulkAllReset = '1';

    btnDeleteAll.addEventListener('click', () => {
      resetDeleteModalToAllMode();
    }, true);
  }

  if (deleteCancelBtn && deleteCancelBtn.dataset.bulkCancelReset !== '1') {
    deleteCancelBtn.dataset.bulkCancelReset = '1';

    deleteCancelBtn.addEventListener('click', () => {
      setTimeout(resetDeleteModalToAllMode, 150);
    });
  }

  if (deleteModal && deleteModal.dataset.bulkOverlayReset !== '1') {
    deleteModal.dataset.bulkOverlayReset = '1';

    deleteModal.addEventListener('click', event => {
      if (event.target === deleteModal) {
        setTimeout(resetDeleteModalToAllMode, 150);
      }
    });
  }

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && bulkDeleteState.modalMode === 'selected') {
      setTimeout(resetDeleteModalToAllMode, 150);
    }
  });
}

function handleDeleteSelected() {
  const ids = [...bulkDeleteState.ids];

  if (ids.length === 0) {
    showToast('No submissions selected.', 'default');
    return;
  }

  openSelectedDeleteModal(ids);
}

function openSelectedDeleteModal(ids) {
  if (!deleteModal) return;

  bulkDeleteState.modalMode = 'selected';
  bulkDeleteState.pendingIds = [...new Set(ids.filter(Boolean))];

  const count = bulkDeleteState.pendingIds.length;

  applySelectedDeleteModalText(count);

  if (confirmPassword) confirmPassword.value = '';
  if (confirmPasswordErr) confirmPasswordErr.classList.remove('visible');

  deleteModal.classList.add('open');
  document.body.style.overflow = 'hidden';

  if (typeof pushModalHistory === 'function') {
    pushModalHistory('delete');
  }

  setTimeout(() => {
    if (confirmPassword) confirmPassword.focus();
  }, 100);
}

function applySelectedDeleteModalText(count) {
  const titleEl = deleteModal?.querySelector('h1, h2, h3, .modal-title');
  const descEl = findDeleteModalDescription();

  if (titleEl) {
    titleEl.textContent = 'Delete Selected Submissions';
  }

  if (descEl) {
    descEl.textContent = `This action is permanent and cannot be undone. ${count} selected student submission record(s) will be deleted from the database. Enter your admin password to confirm.`;
  }

  if (deleteConfirmBtn) {
    deleteConfirmBtn.innerHTML = `
      ${getTrashIconSvg()}
      Delete Selected
    `;
  }
}

function resetDeleteModalToAllMode() {
  if (bulkDeleteState.modalMode !== 'all') {
    bulkDeleteState.modalMode = 'all';
    bulkDeleteState.pendingIds = [];
  }

  const titleEl = deleteModal?.querySelector('h1, h2, h3, .modal-title');
  const descEl = findDeleteModalDescription();

  if (titleEl) {
    titleEl.textContent = 'Delete All Submissions';
  }

  if (descEl) {
    descEl.textContent = 'This action is permanent and cannot be undone. All student submission records and uploaded files will be deleted. Enter your admin password to confirm.';
  }

  if (deleteConfirmBtn && !deleteConfirmBtn.disabled) {
    deleteConfirmBtn.innerHTML = `
      ${getTrashIconSvg()}
      Delete Everything
    `;
  }
}

function findDeleteModalDescription() {
  if (!deleteModal) return null;

  const candidates = [
    '.modal-desc',
    '.modal-description',
    '.modal-subtitle',
    '.modal-text',
    '.delete-modal-desc',
    'p'
  ];

  for (const selector of candidates) {
    const el = deleteModal.querySelector(selector);
    if (el) return el;
  }

  return null;
}

async function handleSelectedDeleteConfirm() {
  const ids = [...new Set(bulkDeleteState.pendingIds.filter(Boolean))];
  const password = getRawValue('confirmPassword');

  if (ids.length === 0) {
    showToast('No submissions selected.', 'default');
    resetDeleteModalToAllMode();

    if (typeof closeDeleteModal === 'function') {
      closeDeleteModal();
    }

    return;
  }

  if (!password) {
    if (confirmPasswordErr) confirmPasswordErr.classList.add('visible');
    return;
  }

  if (deleteConfirmBtn) {
    deleteConfirmBtn.disabled = true;
    deleteConfirmBtn.textContent = 'Deleting selected...';
  }

  try {
    await apiRequest(API.submissions, {
      method: 'DELETE',
      body: JSON.stringify({
        password,
        ids
      })
    });

    const selectedSet = new Set(ids);

    allSubmissions = allSubmissions.filter(submission => !selectedSet.has(submission.id));

    clearBulkSelection();
    updateStats();
    renderSubmissions(getFilteredSubmissions());

    if (typeof closeDeleteModal === 'function') {
      closeDeleteModal();
    }

    showToast('Selected submissions deleted from database.', 'success');

    resetDeleteModalToAllMode();

    if (typeof loadDashboardData === 'function') {
      loadDashboardData({ silent: true });
    }
  } catch (error) {
    console.error('Selected delete failed:', error);

    if (error.status === 401 && /unauthorized|session/i.test(error.message || '')) {
      showToast('Admin session expired. Please login again.', 'error');
      showLogin();
      return;
    }

    if (error.status === 401 || error.status === 403) {
      if (confirmPasswordErr) confirmPasswordErr.classList.add('visible');
      showToast('Invalid admin password.', 'error');
      return;
    }

    showToast(error.message || 'Selected delete failed.', 'error');
  } finally {
    if (deleteConfirmBtn) {
      deleteConfirmBtn.disabled = false;

      if (bulkDeleteState.modalMode === 'selected') {
        deleteConfirmBtn.innerHTML = `
          ${getTrashIconSvg()}
          Delete Selected
        `;
      } else {
        deleteConfirmBtn.innerHTML = `
          ${getTrashIconSvg()}
          Delete Everything
        `;
      }
    }
  }
}