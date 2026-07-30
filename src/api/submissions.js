import { db } from './_db.js';
import {
  sendJson,
  readJson,
  methodNotAllowed,
  cleanText,
  createId,
  createRawToken,
  sha256,
  requireAdmin,
  buildSearchText,
  isFutureDate,
  timingSafeEqualText
} from './_utils.js';

/* ─────────────────────────────────────────────
   Rules
───────────────────────────────────────────── */
const MAX_MEMBERS = 4;
const MIN_MEMBERS = 2;
const EDIT_WINDOW_MINUTES = 10;

const RATE_WINDOW_HOURS = 3;
const IP_SUBMISSION_LIMIT = 500;
const STUDENT_ID_LIMIT = 5;

const MAX_FILE_SIZE = 100 * 1024 * 1024; // 100MB

const ALLOWED_FILE_TYPES = new Set([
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
]);

const ALLOWED_FILE_EXTENSIONS = new Set([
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
]);

/* ─────────────────────────────────────────────
   Basic Helpers
───────────────────────────────────────────── */
function text(value, max = 300) {
  return cleanText(value ?? '', max);
}

function getHeader(req, name) {
  const value = req.headers?.[name.toLowerCase()];
  return Array.isArray(value) ? value[0] : value;
}

function getClientIp(req) {
  const cfIp = getHeader(req, 'cf-connecting-ip');
  const realIp = getHeader(req, 'x-real-ip');
  const forwardedFor = getHeader(req, 'x-forwarded-for');

  const rawIp =
    cfIp ||
    realIp ||
    forwardedFor ||
    req.socket?.remoteAddress ||
    'unknown';

  return String(rawIp).split(',')[0].trim() || 'unknown';
}

function getUserAgent(req) {
  return text(getHeader(req, 'user-agent') || 'unknown', 500);
}

function getIpKey(req) {
  const ip = getClientIp(req);
  const secret =
    process.env.ADMIN_SESSION_SECRET ||
    process.env.TURSO_AUTH_TOKEN ||
    'aol_rate_limit_secret';

  return sha256(`ip:${ip}:${secret}`);
}

function normalizeStudentId(value) {
  return text(value, 100).replace(/\s+/g, '').toLowerCase();
}

function getFileExtension(fileName) {
  const name = String(fileName || '').toLowerCase();
  const index = name.lastIndexOf('.');
  return index >= 0 ? name.slice(index) : '';
}

function normalizeMember(member, index) {
  return {
    id: createId('mem'),
    order: index + 1,
    fullName: text(member?.fullName || member?.full_name, 200),
    studentId: text(member?.studentId || member?.student_id, 100),
    registrationNumber: text(
      member?.registrationNumber || member?.registration_number,
      150
    ),
    department: text(member?.department, 150),
    batch: text(member?.batch, 100)
  };
}

/* ─────────────────────────────────────────────
   Response Mappers
───────────────────────────────────────────── */
function mapMemberRow(row) {
  return {
    id: row.id,
    order: Number(row.member_order),
    memberOrder: Number(row.member_order),
    fullName: row.full_name || '',
    studentId: row.student_id || '',
    registrationNumber: row.registration_number || '',
    department: row.department || '',
    batch: row.batch || ''
  };
}

function mapSubmissionRow(row, members = []) {
  return {
    id: row.id,
    submissionNo: row.submission_no,
    submission_no: row.submission_no,
    submissionType: row.submission_type,
    submission_type: row.submission_type,

    fullName: row.full_name || '',
    full_name: row.full_name || '',
    studentId: row.student_id || '',
    student_id: row.student_id || '',
    registrationNumber: row.registration_number || '',
    registration_number: row.registration_number || '',
    department: row.department || '',
    batch: row.batch || '',

    workTitle: row.work_title || '',
    work_title: row.work_title || '',
    submissionLink: row.submission_link || '',
    submission_link: row.submission_link || '',

    fileUrl: row.file_url || '',
    file_url: row.file_url || '',
    fileName: row.file_name || '',
    file_name: row.file_name || '',
    fileType: row.file_type || '',
    file_type: row.file_type || '',
    fileSize: Number(row.file_size || 0),
    file_size: Number(row.file_size || 0),

    editExpiresAt: row.edit_expires_at || null,
    edit_expires_at: row.edit_expires_at || null,

    createdAt: row.created_at,
    created_at: row.created_at,
    updatedAt: row.updated_at,
    updated_at: row.updated_at,

    members,
    groupMembers: members
  };
}

/* ─────────────────────────────────────────────
   Portal
───────────────────────────────────────────── */
async function getPortalOpen() {
  const result = await db.execute({
    sql: 'SELECT submissions_open FROM portal_settings WHERE id = 1',
    args: []
  });

  const row = result.rows[0];
  return row ? Boolean(row.submissions_open) : true;
}

async function createSubmissionNo() {
  const year = new Date().getFullYear();

  const result = await db.execute({
    sql: `
      SELECT submission_no
      FROM submissions
      WHERE submission_no LIKE ?
      ORDER BY created_at DESC, submission_no DESC
      LIMIT 1
    `,
    args: [`AOL-${year}-%`]
  });

  const last = result.rows[0]?.submission_no || '';
  const lastNumber = Number(last.split('-').pop()) || 0;
  const nextNumber = lastNumber + 1;

  return `AOL-${year}-${String(nextNumber).padStart(3, '0')}`;
}

/* ─────────────────────────────────────────────
   File + Link Validation
───────────────────────────────────────────── */
function validateSubmissionLink(value) {
  const submissionLink = text(value || '', 1000);

  return {
    ok: true,
    value: submissionLink
  };
}

function validateFileMeta(fileName, fileType, fileSize) {
  const name = text(fileName || '', 300);
  const type = text(fileType || '', 150);
  const rawSize = Number(fileSize || 0);
  const size = Number.isFinite(rawSize) && rawSize > 0 ? rawSize : 0;

  if (!name && !type && size === 0) {
    return {
      ok: true,
      fileName: '',
      fileType: '',
      fileSize: 0
    };
  }

  if (size > MAX_FILE_SIZE) {
    return {
      ok: false,
      message: 'File size must be 100MB or less.'
    };
  }

  const ext = getFileExtension(name);
  const typeAllowed = type ? ALLOWED_FILE_TYPES.has(type) : false;
  const extAllowed = ext ? ALLOWED_FILE_EXTENSIONS.has(ext) : false;

  if (!typeAllowed && !extAllowed) {
    return {
      ok: false,
      message: 'File type not allowed. Accepted: PDF, DOC, DOCX, PPT, PPTX, XLSX, ZIP, JPG, PNG, MP4.'
    };
  }

  return {
    ok: true,
    fileName: name,
    fileType: type,
    fileSize: size
  };
}

/* ─────────────────────────────────────────────
   Security Log
───────────────────────────────────────────── */
async function logSecurityEvent(req, {
  action,
  status,
  studentId = '',
  registrationNumber = '',
  reason = ''
}) {
  try {
    const ipAddress = getClientIp(req);
    const ipKey = getIpKey(req);
    const userAgent = getUserAgent(req);

    await db.execute({
      sql: `
        INSERT INTO security_logs (
          id,
          action,
          status,
          ip_address,
          ip_key,
          student_id,
          registration_number,
          reason,
          user_agent
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      args: [
        createId('sec'),
        text(action, 100),
        text(status, 100),
        text(ipAddress, 100),
        ipKey,
        text(studentId, 100),
        text(registrationNumber, 150),
        text(reason, 500),
        userAgent
      ]
    });
  } catch (error) {
    console.warn('Security log failed:', error.message);
  }
}

/* ─────────────────────────────────────────────
   Rate Limit: 3 Hours Reset
───────────────────────────────────────────── */
async function cleanupOldRateLimitRows() {
  await db.execute(`
    DELETE FROM submission_rate_limits
    WHERE created_at < datetime('now', '-${RATE_WINDOW_HOURS} hours')
  `);
}

async function countIpSubmissions(ipKey) {
  const result = await db.execute({
    sql: `
      SELECT COUNT(*) AS total
      FROM submission_rate_limits
      WHERE scope = 'ip_submit'
        AND ip_key = ?
        AND created_at >= datetime('now', '-${RATE_WINDOW_HOURS} hours')
    `,
    args: [ipKey]
  });

  return Number(result.rows?.[0]?.total || 0);
}

async function countStudentSubmissions(studentId) {
  const result = await db.execute({
    sql: `
      SELECT COUNT(*) AS total
      FROM submission_rate_limits
      WHERE scope = 'student_submit'
        AND student_id = ?
        AND created_at >= datetime('now', '-${RATE_WINDOW_HOURS} hours')
    `,
    args: [studentId]
  });

  return Number(result.rows?.[0]?.total || 0);
}

async function checkSubmissionRateLimit(req, ipKey, studentIds) {
  await cleanupOldRateLimitRows();

  const ipCount = await countIpSubmissions(ipKey);

  if (ipCount >= IP_SUBMISSION_LIMIT) {
    await logSecurityEvent(req, {
      action: 'submission',
      status: 'blocked',
      reason: `IP limit reached: ${IP_SUBMISSION_LIMIT} submissions in ${RATE_WINDOW_HOURS} hours.`
    });

    return {
      ok: false,
      status: 429,
      message: `This network has reached the limit of ${IP_SUBMISSION_LIMIT} submissions within ${RATE_WINDOW_HOURS} hours. Please try again later.`
    };
  }

  for (const studentId of studentIds) {
    const studentCount = await countStudentSubmissions(studentId);

    if (studentCount >= STUDENT_ID_LIMIT) {
      await logSecurityEvent(req, {
        action: 'submission',
        status: 'blocked',
        studentId,
        reason: `Student ID limit reached: ${STUDENT_ID_LIMIT} submissions in ${RATE_WINDOW_HOURS} hours.`
      });

      return {
        ok: false,
        status: 429,
        message: `This Student ID has reached the limit of ${STUDENT_ID_LIMIT} submissions within ${RATE_WINDOW_HOURS} hours. Please try again later.`
      };
    }
  }

  return { ok: true };
}

async function saveRateLimitSuccess(ipKey, ipAddress, studentIds) {
  const queries = [
    {
      sql: `
        INSERT INTO submission_rate_limits (
          id,
          scope,
          ip_key,
          ip_address,
          student_id,
          registration_number
        )
        VALUES (?, 'ip_submit', ?, ?, NULL, NULL)
      `,
      args: [createId('rate_ip'), ipKey, ipAddress]
    },
    ...studentIds.map(studentId => ({
      sql: `
        INSERT INTO submission_rate_limits (
          id,
          scope,
          ip_key,
          ip_address,
          student_id,
          registration_number
        )
        VALUES (?, 'student_submit', ?, ?, ?, NULL)
      `,
      args: [createId('rate_student'), ipKey, ipAddress, studentId]
    }))
  ];

  await db.batch(queries, 'write');
}

/* ─────────────────────────────────────────────
   Normalize Input
───────────────────────────────────────────── */
function normalizeSubmissionInput(body) {
  const submissionType = body.submissionType === 'group' ? 'group' : 'individual';

  const workTitle = text(body.workTitle, 300);
  const linkCheck = validateSubmissionLink(body.submissionLink);

  const fileCheck = validateFileMeta(
    body.fileName,
    body.fileType,
    body.fileSize
  );

  if (!workTitle) {
    return {
      ok: false,
      message: 'Work title is required.'
    };
  }

  if (!linkCheck.ok) {
    return {
      ok: false,
      message: linkCheck.message
    };
  }

  if (!fileCheck.ok) {
    return {
      ok: false,
      message: fileCheck.message
    };
  }

  const submissionLink = linkCheck.value;
  const fileUrl = text(body.fileUrl || '', 1000);
  const fileName = fileCheck.fileName;
  const fileType = fileCheck.fileType;
  const fileSize = fileCheck.fileSize;

  const hasSubmissionLink = Boolean(submissionLink);
  const hasFile = Boolean(fileUrl || fileName || fileType || fileSize > 0);

  if (!hasSubmissionLink && !hasFile) {
    return {
      ok: false,
      message: 'Please provide either a submission link or upload a file.'
    };
  }

  if (submissionType === 'individual') {
    const fullName = text(body.fullName, 200);
    const studentId = text(body.studentId, 100);
    const registrationNumber = text(body.registrationNumber, 150);
    const department = text(body.department, 150);
    const batch = text(body.batch, 100);

    if (!fullName || !studentId || !department) {
      return {
        ok: false,
        message: 'Full name, Student ID, and Department are required.'
      };
    }

    const normalizedStudentId = normalizeStudentId(studentId);

    if (!normalizedStudentId) {
      return {
        ok: false,
        message: 'Valid Student ID is required.'
      };
    }

    return {
      ok: true,
      data: {
        submissionType,
        fullName,
        studentId,
        registrationNumber,
        department,
        batch,
        workTitle,
        submissionLink,
        fileUrl,
        fileName,
        fileType,
        fileSize,
        members: [],
        studentIdsForLimit: [normalizedStudentId],
        firstStudentId: normalizedStudentId,
        firstRegistrationNumber: registrationNumber
      }
    };
  }

  const rawMembers = Array.isArray(body.groupMembers)
    ? body.groupMembers
    : Array.isArray(body.members)
      ? body.members
      : [];

  if (rawMembers.length < MIN_MEMBERS || rawMembers.length > MAX_MEMBERS) {
    return {
      ok: false,
      message: 'Group submission must have 2 to 4 members.'
    };
  }

  const members = rawMembers.map(normalizeMember);

  const invalidMember = members.find(member => (
    !member.fullName ||
    !member.studentId ||
    !member.department
  ));

  if (invalidMember) {
    return {
      ok: false,
      message: 'Full name, Student ID, and Department are required for every group member.'
    };
  }

  const studentIdsForLimit = [
    ...new Set(members.map(member => normalizeStudentId(member.studentId)))
  ].filter(Boolean);

  if (studentIdsForLimit.length !== members.length) {
    return {
      ok: false,
      message: 'Duplicate Student ID is not allowed in the same group.'
    };
  }

  const primary = members[0];

  return {
    ok: true,
    data: {
      submissionType,
      fullName: primary.fullName,
      studentId: primary.studentId,
      registrationNumber: primary.registrationNumber,
      department: primary.department,
      batch: primary.batch,
      workTitle,
      submissionLink,
      fileUrl,
      fileName,
      fileType,
      fileSize,
      members,
      studentIdsForLimit,
      firstStudentId: studentIdsForLimit[0] || '',
      firstRegistrationNumber: primary.registrationNumber
    }
  };
}

function buildSearchForSubmission(data) {
  const memberParts = data.members.flatMap(member => [
    member.fullName,
    member.studentId,
    member.registrationNumber,
    member.department,
    member.batch
  ]);

  return buildSearchText([
    data.fullName,
    data.studentId,
    data.registrationNumber,
    data.department,
    data.batch,
    data.workTitle,
    data.submissionLink,
    data.fileName,
    ...memberParts
  ]);
}

/* ─────────────────────────────────────────────
   List + Edit Fetch
───────────────────────────────────────────── */
async function listSubmissions() {
  const submissionsResult = await db.execute({
    sql: `
      SELECT *
      FROM submissions
      ORDER BY created_at DESC
      LIMIT 1000
    `,
    args: []
  });

  const membersResult = await db.execute({
    sql: `
      SELECT *
      FROM group_members
      ORDER BY member_order ASC
    `,
    args: []
  });

  const membersBySubmission = new Map();

  for (const member of membersResult.rows) {
    const list = membersBySubmission.get(member.submission_id) || [];
    list.push(mapMemberRow(member));
    membersBySubmission.set(member.submission_id, list);
  }

  return submissionsResult.rows.map(row => {
    const members = membersBySubmission.get(row.id) || [];
    return mapSubmissionRow(row, members);
  });
}

async function getSubmissionForEdit(id, editToken) {
  const tokenHash = sha256(editToken);

  const submissionResult = await db.execute({
    sql: `
      SELECT *
      FROM submissions
      WHERE id = ?
        AND edit_token_hash = ?
      LIMIT 1
    `,
    args: [id, tokenHash]
  });

  const row = submissionResult.rows[0];

  if (!row || !isFutureDate(row.edit_expires_at)) {
    return null;
  }

  const membersResult = await db.execute({
    sql: `
      SELECT *
      FROM group_members
      WHERE submission_id = ?
      ORDER BY member_order ASC
    `,
    args: [id]
  });

  return mapSubmissionRow(row, membersResult.rows.map(mapMemberRow));
}

/* ─────────────────────────────────────────────
   Create
───────────────────────────────────────────── */
async function createSubmission(req, body) {
  const isOpen = await getPortalOpen();

  if (!isOpen) {
    await logSecurityEvent(req, {
      action: 'submission',
      status: 'blocked',
      reason: 'Submission portal is closed.'
    });

    return {
      ok: false,
      status: 403,
      message: 'Submissions are currently closed.'
    };
  }

  const normalized = normalizeSubmissionInput(body);

  if (!normalized.ok) {
    await logSecurityEvent(req, {
      action: 'submission',
      status: 'rejected',
      reason: normalized.message
    });

    return {
      ok: false,
      status: 400,
      message: normalized.message
    };
  }

  const data = normalized.data;
  const ipAddress = getClientIp(req);
  const ipKey = getIpKey(req);

  const rateLimit = await checkSubmissionRateLimit(
    req,
    ipKey,
    data.studentIdsForLimit
  );

  if (!rateLimit.ok) {
    return {
      ok: false,
      status: rateLimit.status,
      message: rateLimit.message
    };
  }

  const id = createId('sub');
  const submissionNo = await createSubmissionNo();
  const editToken = createRawToken();
  const editTokenHash = sha256(editToken);
  const editExpiresAt = new Date(Date.now() + EDIT_WINDOW_MINUTES * 60 * 1000).toISOString();
  const searchText = buildSearchForSubmission(data);

  const queries = [
    {
      sql: `
        INSERT INTO submissions (
          id,
          submission_no,
          submission_type,

          full_name,
          student_id,
          registration_number,
          department,
          batch,

          work_title,
          submission_link,

          file_url,
          file_name,
          file_type,
          file_size,

          edit_token_hash,
          edit_expires_at,
          search_text
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      args: [
        id,
        submissionNo,
        data.submissionType,

        data.fullName,
        data.studentId,
        data.registrationNumber,
        data.department,
        data.batch,

        data.workTitle,
        data.submissionLink,

        data.fileUrl,
        data.fileName,
        data.fileType,
        data.fileSize,

        editTokenHash,
        editExpiresAt,
        searchText
      ]
    },
    ...data.members.map(member => ({
      sql: `
        INSERT INTO group_members (
          id,
          submission_id,
          member_order,
          full_name,
          student_id,
          registration_number,
          department,
          batch
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `,
      args: [
        member.id,
        id,
        member.order,
        member.fullName,
        member.studentId,
        member.registrationNumber,
        member.department,
        member.batch
      ]
    }))
  ];

  await db.batch(queries, 'write');

  await saveRateLimitSuccess(
    ipKey,
    ipAddress,
    data.studentIdsForLimit
  );

  await logSecurityEvent(req, {
    action: 'submission',
    status: 'success',
    studentId: data.firstStudentId,
    registrationNumber: data.firstRegistrationNumber,
    reason: 'Submission accepted.'
  });

  return {
    ok: true,
    status: 201,
    submission: {
      id,
      submissionId: id,
      submissionNo,
      editToken,
      editExpiresAt
    }
  };
}

/* ─────────────────────────────────────────────
   Update
───────────────────────────────────────────── */
async function updateSubmission(req, body) {
  const id = text(body.id || body.submissionId, 100);
  const editToken = text(body.editToken, 200);

  if (!id || !editToken) {
    return {
      ok: false,
      status: 400,
      message: 'Edit token is missing.'
    };
  }

  const existing = await getSubmissionForEdit(id, editToken);

  if (!existing) {
    return {
      ok: false,
      status: 403,
      message: 'Edit time expired or invalid edit token.'
    };
  }

  const normalized = normalizeSubmissionInput(body);

  if (!normalized.ok) {
    return {
      ok: false,
      status: 400,
      message: normalized.message
    };
  }

  const data = normalized.data;

  const finalFileUrl = data.fileUrl || existing.fileUrl || '';
  const finalFileName = data.fileName || existing.fileName || '';
  const finalFileType = data.fileType || existing.fileType || '';
  const finalFileSize = data.fileSize || existing.fileSize || 0;

  const searchText = buildSearchForSubmission({
    ...data,
    fileUrl: finalFileUrl,
    fileName: finalFileName,
    fileType: finalFileType,
    fileSize: finalFileSize
  });

  const queries = [
    {
      sql: `
        UPDATE submissions
        SET
          submission_type = ?,
          full_name = ?,
          student_id = ?,
          registration_number = ?,
          department = ?,
          batch = ?,
          work_title = ?,
          submission_link = ?,
          file_url = ?,
          file_name = ?,
          file_type = ?,
          file_size = ?,
          search_text = ?,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `,
      args: [
        data.submissionType,
        data.fullName,
        data.studentId,
        data.registrationNumber,
        data.department,
        data.batch,
        data.workTitle,
        data.submissionLink,
        finalFileUrl,
        finalFileName,
        finalFileType,
        finalFileSize,
        searchText,
        id
      ]
    },
    {
      sql: 'DELETE FROM group_members WHERE submission_id = ?',
      args: [id]
    },
    ...data.members.map(member => ({
      sql: `
        INSERT INTO group_members (
          id,
          submission_id,
          member_order,
          full_name,
          student_id,
          registration_number,
          department,
          batch
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `,
      args: [
        member.id,
        id,
        member.order,
        member.fullName,
        member.studentId,
        member.registrationNumber,
        member.department,
        member.batch
      ]
    }))
  ];

  await db.batch(queries, 'write');

  await logSecurityEvent(req, {
    action: 'submission_edit',
    status: 'success',
    studentId: data.firstStudentId,
    registrationNumber: data.firstRegistrationNumber,
    reason: 'Submission edited within allowed time.'
  });

  return {
    ok: true,
    status: 200,
    submission: {
      id,
      submissionId: id,
      submissionNo: existing.submissionNo,
      editExpiresAt: existing.editExpiresAt
    }
  };
}

/* ─────────────────────────────────────────────
   Delete All
───────────────────────────────────────────── */
async function deleteAllSubmissions(req, body) {
  const password = typeof body.password === 'string' ? body.password : '';
  const adminPassword = String(process.env.ADMIN_PASSWORD || '');

  if (!adminPassword || !timingSafeEqualText(password, adminPassword)) {
    await logSecurityEvent(req, {
      action: 'admin_delete',
      status: 'blocked',
      reason: 'Invalid admin password.'
    });

    return {
      ok: false,
      status: 401,
      message: 'Incorrect admin password.'
    };
  }

  const ids = Array.isArray(body.ids)
    ? [...new Set(body.ids.map(id => text(id, 120)).filter(Boolean))]
    : [];

  if (ids.length > 0) {
    const placeholders = ids.map(() => '?').join(',');

    const studentResult = await db.execute({
      sql: `
        SELECT student_id
        FROM submissions
        WHERE id IN (${placeholders})

        UNION

        SELECT student_id
        FROM group_members
        WHERE submission_id IN (${placeholders})
      `,
      args: [...ids, ...ids]
    });

    const studentIds = [
      ...new Set(
        studentResult.rows
          .map(row => normalizeStudentId(row.student_id))
          .filter(Boolean)
      )
    ];

    const queries = [
      {
        sql: `DELETE FROM group_members WHERE submission_id IN (${placeholders})`,
        args: ids
      },
      {
        sql: `DELETE FROM submissions WHERE id IN (${placeholders})`,
        args: ids
      }
    ];

    if (studentIds.length > 0) {
      const studentPlaceholders = studentIds.map(() => '?').join(',');

      queries.push({
        sql: `DELETE FROM submission_rate_limits WHERE student_id IN (${studentPlaceholders})`,
        args: studentIds
      });
    }

    await db.batch(queries, 'write');

    await logSecurityEvent(req, {
      action: 'admin_delete_selected',
      status: 'success',
      reason: `${ids.length} selected submission(s) deleted by admin.`
    });

    return {
      ok: true,
      status: 200,
      message: `${ids.length} selected submission(s) deleted.`
    };
  }

  await db.batch([
    {
      sql: 'DELETE FROM group_members',
      args: []
    },
    {
      sql: 'DELETE FROM submissions',
      args: []
    },
    {
      sql: 'DELETE FROM submission_rate_limits',
      args: []
    }
  ], 'write');

  await logSecurityEvent(req, {
    action: 'admin_delete_all',
    status: 'success',
    reason: 'All submission data deleted by admin.'
  });

  return {
    ok: true,
    status: 200,
    message: 'All submissions deleted.'
  };
}

/* ─────────────────────────────────────────────
   Handler
───────────────────────────────────────────── */
export default async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      const url = new URL(req.url, `https://${req.headers.host}`);
      const id = text(url.searchParams.get('id'), 100);
      const editToken = text(url.searchParams.get('editToken'), 200);

      if (id && editToken) {
        const submission = await getSubmissionForEdit(id, editToken);

        if (!submission) {
          sendJson(res, 403, {
            ok: false,
            message: 'Edit time expired or invalid edit token.'
          });
          return;
        }

        sendJson(res, 200, {
          ok: true,
          submission
        });
        return;
      }

      const session = await requireAdmin(req, res);
      if (!session) return;

      const submissions = await listSubmissions();

      sendJson(res, 200, {
        ok: true,
        submissions
      });
      return;
    }

    if (req.method === 'POST') {
      const body = await readJson(req);
      const result = await createSubmission(req, body);

      sendJson(res, result.status, {
        ok: result.ok,
        message: result.message,
        submission: result.submission,
        submissionId: result.submission?.id || result.submission?.submissionId,
        submissionNo: result.submission?.submissionNo,
        editToken: result.submission?.editToken,
        editExpiresAt: result.submission?.editExpiresAt
      });
      return;
    }

    if (req.method === 'PATCH') {
      const body = await readJson(req);
      const result = await updateSubmission(req, body);

      sendJson(res, result.status, {
        ok: result.ok,
        message: result.message,
        submission: result.submission
      });
      return;
    }

    if (req.method === 'DELETE') {
      const session = await requireAdmin(req, res);
      if (!session) return;

      const body = await readJson(req);
      const result = await deleteAllSubmissions(req, body);

      sendJson(res, result.status, {
        ok: result.ok,
        message: result.message
      });
      return;
    }

    methodNotAllowed(res, ['GET', 'POST', 'PATCH', 'DELETE']);
  } catch (error) {
    console.error('submissions error:', error);

    sendJson(res, 500, {
      ok: false,
      message: error.message || 'Submission request failed.'
    });
  }
}