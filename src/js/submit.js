/**
 * submit.js — Submission form logic
 * Art of Living Submission Portal
 *
 * Frontend only.
 * Backend: /api/submissions handles Turso, security, IP limit, student ID limit, and database.
 */

'use strict';

/* ─────────────────────────────────────────────
   DOM References
───────────────────────────────────────────── */
const typeSelectionCard = document.getElementById('typeSelectionCard');
const formCard          = document.getElementById('formCard');
const form              = document.getElementById('submissionForm');
const submitBtn         = document.getElementById('submitBtn');
const successScreen     = document.getElementById('successScreen');
const closedBanner      = document.getElementById('closedBanner');
const timerDisplay      = document.getElementById('timerDisplay');
const timerBlock        = document.getElementById('timerBlock');
const timerExpired      = document.getElementById('timerExpired');
const editBtn           = document.getElementById('editBtn');
const backBtn           = document.getElementById('backBtn');
const typeBadge         = document.getElementById('typeBadge');
const individualFields  = document.getElementById('individualFields');
const groupFields       = document.getElementById('groupFields');
const memberRows        = document.getElementById('memberRows');
const uploadZone        = document.getElementById('uploadZone');
const fileInput         = document.getElementById('fileUpload');
const uploadFileName    = document.getElementById('uploadFileName');
const uploadProgress    = document.getElementById('uploadProgress');
const progressFill      = document.getElementById('progressFill');
const progressLabel     = document.getElementById('progressLabel');
const globalError       = document.getElementById('globalError');
const globalErrorText   = document.getElementById('globalErrorText');
const btnAddMember      = document.getElementById('btnAddMember');
const btnRemoveMember   = document.getElementById('btnRemoveMember');

/* ─────────────────────────────────────────────
   Constants
───────────────────────────────────────────── */
const API = {
  portal: '/api/portal',
  submissions: '/api/submissions'
};

const MAX_FILE_SIZE_MB = 100;
const MAX_MEMBERS = 4;
const MIN_MEMBERS = 2;

const ALLOWED_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/zip',
  'application/x-zip-compressed',
  'image/jpeg',
  'image/png',
  'video/mp4'
];

const ALLOWED_EXTENSIONS = [
  '.pdf',
  '.doc',
  '.docx',
  '.ppt',
  '.pptx',
  '.xlsx',
  '.zip',
  '.jpg',
  '.jpeg',
  '.png',
  '.mp4'
];

const DEPT_OPTIONS = `
  <option value="" disabled selected>Select department</option>
  <option value="Apparel Manufacturing">Apparel Manufacturing</option>
  <option value="Architecture and Interior Design Technology">Architecture and Interior Design Technology</option>
  <option value="Architecture Technology">Architecture Technology</option>
  <option value="Civil Technology">Civil Technology</option>
  <option value="Computer Science &amp; Technology">Computer Science &amp; Technology</option>
  <option value="Computer Technology">Computer Technology</option>
  <option value="Electrical Technology">Electrical Technology</option>
  <option value="Electronics Technology">Electronics Technology</option>
  <option value="Garments Design and Pattern Making">Garments Design and Pattern Making</option>
  <option value="Graphic Design Technology">Graphic Design Technology</option>
  <option value="Telecommunication Technology">Telecommunication Technology</option>
  <option value="Textile Engineering">Textile Engineering</option>
  <option value="Tourism and hospitality management">Tourism and hospitality management</option>
`;

/* ─────────────────────────────────────────────
   State
───────────────────────────────────────────── */
let submissionType = null;
let currentFile = null;
let currentSubmissionId = null;
let currentEditToken = null;
let currentEditExpiresAtMs = null;
let editMode = false;
let countdownInterval = null;
let memberCount = MIN_MEMBERS;
let portalOpen = true;

/* ─────────────────────────────────────────────
   Init
───────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', init);

async function init() {
  setFooterYear();
  applyOptionalFieldRules();
  bindStaticEvents();
  await loadPortalStatus();
}

function setFooterYear() {
  const footerYear = document.getElementById('footerYear');

  if (footerYear) {
    footerYear.textContent = new Date().getFullYear();
  }
}

function applyOptionalFieldRules() {
  ['regNumber', 'batch', 'linkSubmission', 'fileUpload'].forEach(id => {
    const element = document.getElementById(id);

    if (element) {
      element.removeAttribute('required');
      element.setAttribute('aria-required', 'false');
    }
  });

  ['regNumber', 'batch', 'linkSubmission'].forEach(id => {
    const label = document.querySelector(`label[for="${id}"]`);
    const requiredMark = label?.querySelector('.req');

    if (requiredMark) {
      requiredMark.remove();
    }
  });
}

function bindStaticEvents() {
  const btnIndividual = document.getElementById('btnIndividual');
  const btnGroup = document.getElementById('btnGroup');

  if (btnIndividual) {
    btnIndividual.addEventListener('click', () => selectType('individual'));
  }

  if (btnGroup) {
    btnGroup.addEventListener('click', () => selectType('group'));
  }

  if (backBtn) {
    backBtn.addEventListener('click', handleBack);
  }

  if (btnAddMember) {
    btnAddMember.addEventListener('click', addMember);
  }

  if (btnRemoveMember) {
    btnRemoveMember.addEventListener('click', removeMember);
  }

  bindFileEvents();
  bindLiveValidation();

  if (form) {
    form.addEventListener('submit', handleSubmit);
  }

  if (editBtn) {
    editBtn.addEventListener('click', handleEditClick);
  }

  if (memberRows) {
    memberRows.addEventListener('input', handleMemberFieldInput);
    memberRows.addEventListener('change', handleMemberFieldInput);
  }
}

/* ─────────────────────────────────────────────
   API Helpers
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

async function loadPortalStatus() {
  try {
    const data = await apiRequest(API.portal, {
      method: 'GET'
    });

    portalOpen = data.submissionsOpen !== false;

    if (closedBanner) {
      closedBanner.style.display = portalOpen ? 'none' : 'flex';
    }
  } catch (error) {
    console.warn('Could not load portal status:', error);
    portalOpen = true;
  }
}

/* ─────────────────────────────────────────────
   Type Selection
───────────────────────────────────────────── */
function selectType(type) {
  if (!['individual', 'group'].includes(type)) return;

  submissionType = type;
  hideGlobalError();

  if (type === 'individual') {
    if (individualFields) individualFields.style.display = '';
    if (groupFields) groupFields.style.display = 'none';

    if (typeBadge) {
      typeBadge.innerHTML = `
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
        Individual Submission`;
    }
  }

  if (type === 'group') {
    if (individualFields) individualFields.style.display = 'none';
    if (groupFields) groupFields.style.display = '';

    if (typeBadge) {
      typeBadge.innerHTML = `
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87"/><path d="M16 3.13a4 4 0 010 7.75"/></svg>
        Group Submission`;
    }

    if (!editMode) {
      memberCount = MIN_MEMBERS;
      renderMemberRows();
    }
  }

  if (typeSelectionCard) typeSelectionCard.style.display = 'none';

  if (formCard) {
    formCard.style.display = '';
    formCard.classList.add('animate-fade-up');
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function handleBack() {
  if (formCard) formCard.style.display = 'none';
  if (typeSelectionCard) typeSelectionCard.style.display = '';
  if (form) form.style.display = '';
  if (successScreen) successScreen.classList.remove('visible');

  clearInterval(countdownInterval);
  resetForm();

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ─────────────────────────────────────────────
   Group Members
───────────────────────────────────────────── */
function renderMemberRows(existingMembers = []) {
  if (!memberRows) return;

  memberRows.innerHTML = '';

  for (let index = 0; index < memberCount; index++) {
    memberRows.appendChild(createMemberRow(index));
  }

  existingMembers.slice(0, MAX_MEMBERS).forEach((member, index) => {
    setValue(`m_name_${index}`, member.fullName || member.full_name || '');
    setValue(`m_id_${index}`, member.studentId || member.student_id || '');
    setValue(`m_reg_${index}`, member.registrationNumber || member.registration_number || '');
    setValue(`m_dept_${index}`, member.department || '');
    setValue(`m_batch_${index}`, member.batch || '');
  });

  updateMemberControls();
}

function createMemberRow(index) {
  const num = index + 1;
  const div = document.createElement('div');

  div.className = 'member-row';
  div.setAttribute('aria-label', `Member ${num}`);

  div.innerHTML = `
    <div class="member-row-header">
      <span class="member-row-label">Member ${num}</span>
    </div>

    <div class="form-row">
      <div class="form-group">
        <label class="form-label" for="m_name_${index}">Full Name <span class="req" aria-label="required">*</span></label>
        <input type="text" id="m_name_${index}" class="form-input member-field" data-member="${index}" data-field="fullName" placeholder="e.g. Md. Adib Hasan" aria-required="true" maxlength="200" autocomplete="name" />
        <span class="form-error member-error" id="m_name_${index}-error" role="alert">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" width="14" height="14"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
          Name is required.
        </span>
      </div>

      <div class="form-group">
        <label class="form-label" for="m_id_${index}">Student ID <span class="req" aria-label="required">*</span></label>
        <input type="text" id="m_id_${index}" class="form-input member-field" data-member="${index}" data-field="studentId" placeholder="e.g. 221345" aria-required="true" maxlength="100" autocomplete="off" />
        <span class="form-error member-error" id="m_id_${index}-error" role="alert">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" width="14" height="14"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
          Student ID is required.
        </span>
      </div>
    </div>

    <div class="form-row">
      <div class="form-group">
        <label class="form-label" for="m_reg_${index}">Registration Number</label>
        <input type="text" id="m_reg_${index}" class="form-input member-field" data-member="${index}" data-field="registrationNumber" placeholder="e.g. REG-2022-1234" aria-required="false" maxlength="150" autocomplete="off" />
      </div>

      <div class="form-group">
        <label class="form-label" for="m_dept_${index}">Department <span class="req" aria-label="required">*</span></label>
        <select id="m_dept_${index}" class="form-select member-field" data-member="${index}" data-field="department" aria-required="true">
          ${DEPT_OPTIONS}
        </select>
        <span class="form-error member-error" id="m_dept_${index}-error" role="alert">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" width="14" height="14"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
          Department is required.
        </span>
      </div>
    </div>

    <div class="form-row">
      <div class="form-group">
        <label class="form-label" for="m_batch_${index}">Batch</label>
        <input type="text" id="m_batch_${index}" class="form-input member-field" data-member="${index}" data-field="batch" placeholder="e.g. Batch 47 / 2022" aria-required="false" maxlength="100" autocomplete="off" />
      </div>
      <div class="form-group"></div>
    </div>
  `;

  return div;
}

function addMember() {
  if (memberCount >= MAX_MEMBERS) return;

  const currentMembers = collectGroupMembersSoft();
  memberCount += 1;
  renderMemberRows(currentMembers);
}

function removeMember() {
  if (memberCount <= MIN_MEMBERS) return;

  const currentMembers = collectGroupMembersSoft();
  memberCount -= 1;
  renderMemberRows(currentMembers.slice(0, memberCount));
}

function updateMemberControls() {
  if (!btnAddMember || !btnRemoveMember) return;

  btnAddMember.disabled = memberCount >= MAX_MEMBERS;
  btnRemoveMember.disabled = memberCount <= MIN_MEMBERS;

  btnAddMember.style.opacity = memberCount >= MAX_MEMBERS ? '0.4' : '1';
  btnRemoveMember.style.opacity = memberCount <= MIN_MEMBERS ? '0.4' : '1';
}

function handleMemberFieldInput(event) {
  const target = event.target;

  if (!target || !target.classList.contains('member-field')) return;

  if (String(target.value || '').trim()) {
    clearFieldError(target.id);
  }
}

/* ─────────────────────────────────────────────
   File Zone
───────────────────────────────────────────── */
function bindFileEvents() {
  if (!uploadZone || !fileInput) return;

  let fileDialogOpening = false;

  function openFilePicker() {
    if (fileDialogOpening) return;

    fileDialogOpening = true;

    /*
      Same file আবার select করলেও change event trigger করার জন্য
      picker open করার আগে value reset করা হলো.
    */
    fileInput.value = '';
    fileInput.click();

    setTimeout(() => {
      fileDialogOpening = false;
    }, 700);
  }

  uploadZone.addEventListener('click', event => {
    /*
      Input/label/interactive child থেকে click bubble হলে
      duplicate file picker open হওয়া prevent করবে.
    */
    if (event.target === fileInput) return;

    event.preventDefault();
    event.stopPropagation();

    openFilePicker();
  });

  uploadZone.addEventListener('dragover', event => {
    event.preventDefault();
    uploadZone.classList.add('dragover');
  });

  uploadZone.addEventListener('dragleave', () => {
    uploadZone.classList.remove('dragover');
  });

  uploadZone.addEventListener('drop', event => {
    event.preventDefault();
    uploadZone.classList.remove('dragover');

    const file = event.dataTransfer?.files?.[0];

    if (file) {
      handleFile(file);
    }
  });

  uploadZone.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();

      openFilePicker();
    }
  });

  fileInput.addEventListener('click', event => {
    event.stopPropagation();
  });

  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];

    if (file) {
      handleFile(file);
    }
  });
}

function handleFile(file) {
  const ext = getFileExtension(file.name);
  const sizeOk = file.size <= MAX_FILE_SIZE_MB * 1024 * 1024;
  const typeOk = ALLOWED_TYPES.includes(file.type) || ALLOWED_EXTENSIONS.includes(ext);

  if (!typeOk) {
    resetSelectedFile();
    setFieldError('fileUpload', 'File type not allowed. Accepted: PDF, DOC, DOCX, PPT, PPTX, XLSX, ZIP, JPG, PNG, MP4.');
    return;
  }

  if (!sizeOk) {
    resetSelectedFile();
    setFieldError('fileUpload', `File exceeds 100MB limit (${(file.size / 1024 / 1024).toFixed(1)}MB selected).`);
    return;
  }

  currentFile = file;
  clearFieldError('fileUpload');
  clearFieldError('linkSubmission');

  if (uploadZone) uploadZone.classList.add('has-file');
  if (uploadFileName) uploadFileName.textContent = file.name;

  hideUploadProgress();
}

function resetSelectedFile() {
  currentFile = null;

  if (fileInput) fileInput.value = '';
  if (uploadZone) uploadZone.classList.remove('has-file');
  if (uploadFileName) uploadFileName.textContent = '';

  hideUploadProgress();
}

function getFileExtension(fileName) {
  const parts = String(fileName || '').split('.');

  if (parts.length < 2) return '';

  return `.${parts.pop().toLowerCase()}`;
}

async function uploadFileToBlob(file) {
  if (!file) {
    return null;
  }

  try {
    showUploadProgress(3, 'Preparing upload...');

    const { upload } = await import('https://esm.sh/@vercel/blob/client?bundle');

    const safeFileName = String(file.name || 'submission-file')
      .replace(/[^\w.\-() ]+/g, '_')
      .slice(0, 180);

    const pathname = `submissions/${Date.now()}-${safeFileName}`;

    const blob = await upload(pathname, file, {
      access: 'public',
      handleUploadUrl: '/api/upload',
      contentType: file.type || 'application/octet-stream',
      multipart: file.size > 5 * 1024 * 1024,
      onUploadProgress: progress => {
        const percent = Math.max(1, Math.min(100, Math.round(progress.percentage || 0)));
        showUploadProgress(percent, `Uploading file ${percent}%`);
      }
    });

    showUploadProgress(100, 'Upload complete');

    return {
      fileUrl: blob.downloadUrl || blob.url || '',
      fileName: file.name || safeFileName,
      fileType: file.type || blob.contentType || '',
      fileSize: Number(file.size || 0)
    };
  } catch (error) {
    console.error('Blob upload failed:', error);
    throw new Error(error.message || 'File upload failed. Please try again.');
  }
}

/* ─────────────────────────────────────────────
   Validation Helpers
───────────────────────────────────────────── */
function setFieldError(fieldId, message) {
  const input = document.getElementById(fieldId);
  const errorEl = document.getElementById(`${fieldId}-error`);

  if (input) {
    input.classList.add('error');
    input.classList.remove('success');
  }

  if (errorEl) {
    if (fieldId === 'fileUpload') {
      const fileText = document.getElementById('fileUpload-error-text');

      if (fileText && message) {
        fileText.textContent = message;
      }
    }

    errorEl.classList.add('visible');
  }
}

function clearFieldError(fieldId) {
  const input = document.getElementById(fieldId);
  const errorEl = document.getElementById(`${fieldId}-error`);

  if (input) {
    input.classList.remove('error');
  }

  if (errorEl) {
    errorEl.classList.remove('visible');
  }
}

function setFieldSuccess(fieldId) {
  const input = document.getElementById(fieldId);

  if (input) {
    input.classList.remove('error');
    input.classList.add('success');
  }
}

function showGlobalError(message) {
  if (!globalError || !globalErrorText) return;

  globalErrorText.textContent = message;
  globalError.classList.add('visible');

  window.scrollTo({
    top: Math.max(0, globalError.getBoundingClientRect().top + window.scrollY - 120),
    behavior: 'smooth'
  });
}

function hideGlobalError() {
  if (globalError) {
    globalError.classList.remove('visible');
  }
}

function bindLiveValidation() {
  ['fullName', 'studentId', 'regNumber', 'batch', 'workTitle'].forEach(id => {
    const element = document.getElementById(id);

    if (!element) return;

    element.addEventListener('blur', () => {
      if (element.value.trim()) {
        clearFieldError(id);
        setFieldSuccess(id);
      }
    });

    element.addEventListener('input', () => {
      if (element.value.trim()) {
        clearFieldError(id);
      }
    });
  });

  const department = document.getElementById('department');

  if (department) {
    department.addEventListener('change', () => clearFieldError('department'));
  }

  const linkSubmission = document.getElementById('linkSubmission');

  if (linkSubmission) {
    linkSubmission.addEventListener('input', () => {
      if (linkSubmission.value.trim()) {
        clearFieldError('linkSubmission');
        clearFieldError('fileUpload');
        hideGlobalError();
      }
    });
  }
}

/* ─────────────────────────────────────────────
   Form Submit
───────────────────────────────────────────── */
async function handleSubmit(event) {
  event.preventDefault();
  hideGlobalError();

  if (!portalOpen) {
    showGlobalError('Submissions are currently closed.');
    return;
  }

  if (!submissionType) {
    showGlobalError('Please select a submission type first.');
    return;
  }

  const isValid = submissionType === 'group'
    ? validateGroupForm()
    : validateIndividualForm();

  if (!isValid) return;

  setLoading(true);

  try {
    const uploadedFile = currentFile
      ? await uploadFileToBlob(currentFile)
      : null;

    const payload = buildPayload(uploadedFile);

    const result = await apiRequest(API.submissions, {
      method: editMode ? 'PATCH' : 'POST',
      body: JSON.stringify(payload)
    });

    const submission = result.submission || {};

    currentSubmissionId =
      submission.id ||
      submission.submissionId ||
      result.submissionId ||
      currentSubmissionId;

    currentEditToken =
      submission.editToken ||
      result.editToken ||
      currentEditToken;

    currentEditExpiresAtMs = parseDateToMs(
      submission.editExpiresAt ||
      result.editExpiresAt
    );

    setLoading(false);
    hideUploadProgress();
    showSuccessScreen(currentEditExpiresAtMs);
  } catch (error) {
    console.error('Submission error:', error);

    setLoading(false);
    showGlobalError(error.message || 'Submission failed. Please check your connection and try again.');
  }
}

function buildPayload(uploadedFile = null) {
  const fileMeta = uploadedFile || getSelectedFileMeta();

  const basePayload = {
    submissionType,
    workTitle: getValue('workTitle'),
    submissionLink: getValue('linkSubmission'),
    fileUrl: fileMeta.fileUrl || '',
    fileName: fileMeta.fileName,
    fileType: fileMeta.fileType,
    fileSize: fileMeta.fileSize
  };

  if (editMode) {
    basePayload.id = currentSubmissionId;
    basePayload.editToken = currentEditToken;
  }

  if (submissionType === 'individual') {
    return {
      ...basePayload,
      fullName: getValue('fullName'),
      studentId: getValue('studentId'),
      registrationNumber: getValue('regNumber'),
      department: getValue('department'),
      batch: getValue('batch'),
      members: [],
      groupMembers: []
    };
  }

  const members = collectGroupMembers();

  return {
    ...basePayload,
    fullName: members[0]?.fullName || '',
    studentId: members[0]?.studentId || '',
    registrationNumber: members[0]?.registrationNumber || '',
    department: members[0]?.department || '',
    batch: members[0]?.batch || '',
    members,
    groupMembers: members
  };
}

function getSelectedFileMeta() {
  if (!currentFile) {
    return {
      fileUrl: '',
      fileName: '',
      fileType: '',
      fileSize: 0
    };
  }

  return {
    fileUrl: '',
    fileName: currentFile.name || '',
    fileType: currentFile.type || '',
    fileSize: Number(currentFile.size || 0)
  };
}

/* ─────────────────────────────────────────────
   Collect Data
───────────────────────────────────────────── */
function collectGroupMembers() {
  const members = [];

  for (let index = 0; index < memberCount; index++) {
    members.push({
      fullName: getValue(`m_name_${index}`),
      studentId: getValue(`m_id_${index}`),
      registrationNumber: getValue(`m_reg_${index}`),
      department: getValue(`m_dept_${index}`),
      batch: getValue(`m_batch_${index}`)
    });
  }

  return members;
}

function collectGroupMembersSoft() {
  return collectGroupMembers();
}

/* ─────────────────────────────────────────────
   Validate Forms
───────────────────────────────────────────── */
function validateIndividualForm() {
  let valid = true;
  hideGlobalError();

  [
    { id: 'fullName', msg: 'Full name is required.' },
    { id: 'studentId', msg: 'Student ID is required.' },
    { id: 'department', msg: 'Please select your department.' },
    { id: 'workTitle', msg: 'Work title is required.' }
  ].forEach(({ id, msg }) => {
    const value = getValue(id);

    if (!value) {
      setFieldError(id, msg);
      valid = false;
    } else {
      clearFieldError(id);
    }
  });

  clearFieldError('regNumber');
  clearFieldError('batch');

  return validateSharedFields(valid);
}

function validateGroupForm() {
  let valid = true;
  hideGlobalError();

  for (let index = 0; index < memberCount; index++) {
    [
      { id: `m_name_${index}`, msg: 'Name is required.' },
      { id: `m_id_${index}`, msg: 'Student ID is required.' },
      { id: `m_dept_${index}`, msg: 'Department is required.' }
    ].forEach(({ id, msg }) => {
      if (!getValue(id)) {
        setFieldError(id, msg);
        valid = false;
      } else {
        clearFieldError(id);
      }
    });

    clearFieldError(`m_reg_${index}`);
    clearFieldError(`m_batch_${index}`);
  }

  if (!getValue('workTitle')) {
    setFieldError('workTitle', 'Work title is required.');
    valid = false;
  } else {
    clearFieldError('workTitle');
  }

  if (!validateGroupDuplicates()) {
    valid = false;
  }

  return validateSharedFields(valid);
}

function validateGroupDuplicates() {
  const members = collectGroupMembers();

  const studentIds = members
    .map(member => normalizeSimple(member.studentId))
    .filter(Boolean);

  const regNumbers = members
    .map(member => normalizeSimple(member.registrationNumber))
    .filter(Boolean);

  if (new Set(studentIds).size !== studentIds.length) {
    showGlobalError('Duplicate Student ID is not allowed in the same group.');
    return false;
  }

  if (new Set(regNumbers).size !== regNumbers.length) {
    showGlobalError('Duplicate Registration Number is not allowed in the same group.');
    return false;
  }

  return true;
}

function validateSharedFields(valid) {
  const link = getValue('linkSubmission');
  const hasFile = Boolean(currentFile);

  if (!link && !hasFile) {
    setFieldError('linkSubmission', 'Provide a submission link or upload a file.');
    setFieldError('fileUpload', 'Upload a file or provide a submission link.');
    showGlobalError('Please provide either a submission link or upload a file.');
    return false;
  }

  clearFieldError('linkSubmission');
  clearFieldError('fileUpload');

  return valid;
}

function normalizeSimple(value) {
  return String(value || '').replace(/\s+/g, '').toLowerCase();
}

/* ─────────────────────────────────────────────
   Success + Countdown
───────────────────────────────────────────── */
function showSuccessScreen(editExpiresAtMs) {
  if (form) form.style.display = 'none';
  if (successScreen) successScreen.classList.add('visible');

  startCountdown(editExpiresAtMs);
}

function startCountdown(editExpiresAtMs) {
  clearInterval(countdownInterval);

  if (!editExpiresAtMs || Number.isNaN(editExpiresAtMs)) {
    expireEditTimer();
    return;
  }

  function tick() {
    const remaining = editExpiresAtMs - Date.now();

    if (remaining <= 0) {
      expireEditTimer();
      return;
    }

    const minutes = Math.floor(remaining / 60000);
    const seconds = Math.floor((remaining % 60000) / 1000);

    if (timerDisplay) {
      timerDisplay.textContent = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    }
  }

  if (timerBlock) timerBlock.style.display = '';
  if (timerExpired) timerExpired.classList.remove('visible');
  if (editBtn) editBtn.style.display = '';

  tick();
  countdownInterval = setInterval(tick, 1000);
}

function expireEditTimer() {
  clearInterval(countdownInterval);

  currentEditToken = null;
  currentEditExpiresAtMs = null;
  editMode = false;

  if (timerDisplay) timerDisplay.textContent = '00:00';
  if (timerBlock) timerBlock.style.display = 'none';
  if (timerExpired) timerExpired.classList.add('visible');
  if (editBtn) editBtn.style.display = 'none';
}

/* ─────────────────────────────────────────────
   Edit
───────────────────────────────────────────── */
async function handleEditClick() {
  hideGlobalError();

  if (!currentSubmissionId || !currentEditToken || !currentEditExpiresAtMs) {
    expireEditTimer();
    return;
  }

  if (Date.now() >= currentEditExpiresAtMs) {
    expireEditTimer();
    return;
  }

  setLoading(true);

  try {
    const url = `${API.submissions}?id=${encodeURIComponent(currentSubmissionId)}&editToken=${encodeURIComponent(currentEditToken)}`;
    const data = await apiRequest(url, {
      method: 'GET'
    });

    populateFormForEdit(data.submission);

    setLoading(false);
  } catch (error) {
    console.error('Could not load submission for edit:', error);

    setLoading(false);
    showGlobalError(error.message || 'Could not load your submission for editing.');
  }
}

function populateFormForEdit(submission) {
  if (!submission) return;

  if (successScreen) successScreen.classList.remove('visible');
  if (form) form.style.display = '';

  editMode = true;

  const btnText = submitBtn?.querySelector('.btn-text');

  if (btnText) {
    btnText.textContent = 'Save Changes';
  }

  submissionType = submission.submissionType || submission.submission_type || 'individual';

  if (submissionType === 'group') {
    if (individualFields) individualFields.style.display = 'none';
    if (groupFields) groupFields.style.display = '';

    const members = Array.isArray(submission.members)
      ? submission.members
      : Array.isArray(submission.groupMembers)
        ? submission.groupMembers
        : [];

    memberCount = Math.min(
      MAX_MEMBERS,
      Math.max(MIN_MEMBERS, members.length || MIN_MEMBERS)
    );

    renderMemberRows(members);
  } else {
    if (individualFields) individualFields.style.display = '';
    if (groupFields) groupFields.style.display = 'none';

    setValue('fullName', submission.fullName || submission.full_name || '');
    setValue('studentId', submission.studentId || submission.student_id || '');
    setValue('regNumber', submission.registrationNumber || submission.registration_number || '');
    setValue('department', submission.department || '');
    setValue('batch', submission.batch || '');
  }

  setValue('workTitle', submission.workTitle || submission.work_title || '');
  setValue('linkSubmission', submission.submissionLink || submission.submission_link || '');

  if (submission.fileName || submission.file_name) {
    if (uploadZone) uploadZone.classList.add('has-file');
    if (uploadFileName) uploadFileName.textContent = submission.fileName || submission.file_name;
  }

  applyOptionalFieldRules();

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ─────────────────────────────────────────────
   UI State
───────────────────────────────────────────── */
function setLoading(loading) {
  if (!submitBtn) return;

  submitBtn.disabled = Boolean(loading);
  submitBtn.classList.toggle('loading', Boolean(loading));
}

function showUploadProgress(percent, label) {
  if (!uploadProgress || !progressFill || !progressLabel) return;

  uploadProgress.classList.add('visible');
  progressFill.style.width = `${percent}%`;
  progressFill.parentElement?.setAttribute('aria-valuenow', String(percent));
  progressLabel.textContent = label || `${percent}%`;
}

function hideUploadProgress() {
  if (!uploadProgress) return;

  uploadProgress.classList.remove('visible');

  if (progressFill) {
    progressFill.style.width = '0%';
    progressFill.parentElement?.setAttribute('aria-valuenow', '0');
  }

  if (progressLabel) {
    progressLabel.textContent = '';
  }
}

function resetForm() {
  if (form) form.reset();

  currentFile = null;
  currentSubmissionId = null;
  currentEditToken = null;
  currentEditExpiresAtMs = null;
  editMode = false;
  submissionType = null;
  memberCount = MIN_MEMBERS;

  if (uploadZone) {
    uploadZone.classList.remove('has-file');
    uploadZone.classList.remove('dragover');
  }

  if (fileInput) fileInput.value = '';
  if (uploadFileName) uploadFileName.textContent = '';

  hideUploadProgress();
  hideGlobalError();

  const btnText = submitBtn?.querySelector('.btn-text');

  if (btnText) {
    btnText.textContent = 'Submit Work';
  }

  document.querySelectorAll('.error').forEach(el => el.classList.remove('error'));
  document.querySelectorAll('.success').forEach(el => el.classList.remove('success'));
  document.querySelectorAll('.form-error.visible').forEach(el => el.classList.remove('visible'));

  applyOptionalFieldRules();
}

/* ─────────────────────────────────────────────
   Small Helpers
───────────────────────────────────────────── */
function getValue(id) {
  const element = document.getElementById(id);
  return String(element?.value || '').trim();
}

function setValue(id, value) {
  const element = document.getElementById(id);

  if (element) {
    element.value = value;
  }
}

function parseDateToMs(dateValue) {
  const time = new Date(dateValue).getTime();
  return Number.isFinite(time) ? time : null;
}