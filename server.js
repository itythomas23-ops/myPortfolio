import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createPool } from './database.js';

const ROOT = dirname(fileURLToPath(import.meta.url));
const SESSION_COOKIE = 'portfolio_admin';
const SESSION_LIFETIME_MS = 8 * 60 * 60 * 1000;
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const DEFAULT_PROFILE = {
  name: 'Ity Thomas',
  location: 'Abuja, Nigeria',
  headline: 'Software Development | Data Analytics | Artificial Intelligence | Executive Administration',
  summary: 'Versatile professional leveraging a rare blend of full-stack software development, AI model integration, data analytics, and executive corporate governance. Experienced in building automated web tools, analyzing organizational data, and streamlining legal/administrative operations.'
};

const DEFAULT_SKILLS = [
  {
    title: 'Software Engineering',
    skills: ['Go (Golang)', 'Python', 'JavaScript (ES6+)', 'HTML5 & CSS3', 'Tailwind CSS', 'RESTful APIs']
  },
  {
    title: 'Data Analytics & AI',
    skills: ['Data Modeling', 'Customer Segmentation', 'Predictive Analytics', 'Generative AI', 'Meta AI Workflows', 'Prompt Engineering']
  },
  {
    title: 'Executive & Corporate',
    skills: ['Company Secretarial', 'Corporate Governance', 'Stakeholder Relations', 'Process Automation', 'Reporting & Compliance']
  },
  {
    title: 'Tools & DevOps',
    skills: ['Git & GitHub', 'VS Code', 'Render Cloud', 'Linux CLI', 'Netlify / GitHub Pages']
  }
];

const DEFAULT_PROJECTS = [
  {
    title: 'IBTHub.tech Services Platform',
    category: 'web',
    badge: 'Live Platform',
    description: 'A digital hub engineered to provide business tech services, software consulting, and automated client intake solutions.',
    details: 'Built with responsive HTML5, Tailwind CSS, and lightweight JS. Deployed on Render with SSL enforcement and modular UI components.',
    link: 'https://ibthub-tech.onrender.com/',
    tech: ['HTML5/JS', 'Tailwind CSS', 'Render Cloud']
  },
  {
    title: 'BizSabi AI SME Advisor',
    category: 'ai-data',
    badge: 'AI Assistant',
    description: 'An AI-driven assistant specifically designed for West African small businesses to assist with operational queries and growth strategies.',
    details: 'Leverages Meta AI endpoints and structured prompt templates to process user business queries and generate actionable strategy summaries.',
    link: 'https://github.com/itythomas23-ops',
    tech: ['Meta AI', 'Python', 'Prompt Engineering']
  },
  {
    title: 'SME Customer Segmentation Model',
    category: 'ai-data',
    badge: 'Data Analytics',
    description: 'Analytical Machine Learning pipeline categorizing commercial clients into distinct clusters for tailored customer retention.',
    details: 'Utilizes Python Pandas for preprocessing and Scikit-Learn K-Means clustering algorithm to identify key spenders and churn risks.',
    link: 'https://github.com/itythomas23-ops',
    tech: ['Python', 'Pandas', 'Scikit-Learn']
  },
  {
    title: 'Inventory Reorder Notification System',
    category: 'tools',
    badge: 'Automation',
    description: 'Automated inventory threshold tracker calculating economic reorder points for small retail operators.',
    details: 'Engineered in Go for ultra-fast computational checks over product catalog datasets, issuing real-time replenishment alerts.',
    link: 'https://github.com/itythomas23-ops',
    tech: ['Go (Golang)', 'Algorithms', 'Automation']
  },
  {
    title: 'Job Application Tracker Dashboard',
    category: 'web',
    badge: 'Dashboard',
    description: 'Full-stack personal career management tool tracking application status, interview schedules, and recruiter communications.',
    details: 'Features clean dynamic table sorting, persistent storage capabilities, and status analytics breakdown.',
    link: 'https://github.com/itythomas23-ops',
    tech: ['JavaScript', 'REST APIs', 'Tailwind CSS']
  },
  {
    title: 'Groupie Tracker Web Service',
    category: 'web',
    badge: 'Web Service',
    description: 'Interactive Golang web application visualizing concert dates, locations, and band relations using REST API consumption.',
    details: 'Implemented custom HTTP multiplexers in Go, robust error-handling templates, and responsive frontend data binding.',
    link: 'https://github.com/itythomas23-ops',
    tech: ['Go', 'JSON API', 'HTML Templates']
  },
  {
    title: 'ASCII Art Web Utility',
    category: 'tools',
    badge: 'Developer Tool',
    description: 'A web-based ASCII art generator converting plain text inputs into customized terminal-style banner representations.',
    details: 'Written in Go to parse font banner files line-by-line and serve generated outputs via a sleek web interface.',
    link: 'https://github.com/itythomas23-ops',
    tech: ['Go HTTP', 'Parsing Algorithm', 'Web UI']
  }
];

const DEFAULT_CONTACT = {
  intro: 'Open for software engineering roles, data projects, & executive administrative contracts',
  email: 'itythomas23@gmail.com',
  linkedin: 'https://linkedin.com/in/ity-thomas',
  github: 'https://github.com/itythomas23-ops',
  location: 'Abuja, Federal Capital Territory, Nigeria',
  phone: ''
};

function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  return { salt, hash: scryptSync(password, salt, 64).toString('hex') };
}

function passwordMatches(password, salt, storedHash) {
  const candidate = Buffer.from(hashPassword(password, salt).hash, 'hex');
  const expected = Buffer.from(storedHash, 'hex');
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

function digestToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function readCookie(request, name) {
  for (const cookie of request.headers.cookie?.split(';') ?? []) {
    const [key, ...valueParts] = cookie.trim().split('=');
    if (key === name) return valueParts.join('=');
  }
  return null;
}

function tokensMatch(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string') return false;
  const leftBytes = Buffer.from(left);
  const rightBytes = Buffer.from(right);
  return leftBytes.length === rightBytes.length && timingSafeEqual(leftBytes, rightBytes);
}

function validateProfile(body) {
  const lengths = { name: 80, location: 120, headline: 180, summary: 1500 };
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Provide profile details as an object.' };
  }

  const profile = {};
  for (const [field, maxLength] of Object.entries(lengths)) {
    if (typeof body[field] !== 'string') return { error: `Enter a valid ${field}.` };
    profile[field] = body[field].trim();
    if (!profile[field] || profile[field].length > maxLength) {
      return { error: `${field} must be between 1 and ${maxLength} characters.` };
    }
  }
  return { profile };
}

function validateSkills(body) {
  if (!Array.isArray(body) || body.length > 12) {
    return { error: 'Skills must contain no more than 12 groups.' };
  }
  const skills = [];
  for (const [index, group] of body.entries()) {
    if (!group || typeof group !== 'object' || Array.isArray(group)) {
      return { error: `Enter valid details for skill group ${index + 1}.` };
    }
    if (typeof group.title !== 'string' || !group.title.trim() || group.title.trim().length > 80) {
      return { error: `Skill group ${index + 1} needs a title of 1–80 characters.` };
    }
    if (!Array.isArray(group.skills) || group.skills.length > 40) {
      return { error: `Skill group ${index + 1} must contain no more than 40 skills.` };
    }
    const values = [];
    for (const skill of group.skills) {
      if (typeof skill !== 'string' || !skill.trim() || skill.trim().length > 60) {
        return { error: `Each skill in group ${index + 1} must be 1–60 characters.` };
      }
      values.push(skill.trim());
    }
    skills.push({ title: group.title.trim(), skills: values });
  }
  return { value: skills };
}

function validateHttpUrl(value, field, maxLength = 2048) {
  if (typeof value !== 'string' || value.length > maxLength) {
    return { error: `${field} must be no more than ${maxLength} characters.` };
  }
  const trimmed = value.trim();
  if (!trimmed) return { value: '' };
  try {
    const parsed = new URL(trimmed);
    if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname || parsed.username || parsed.password) {
      return { error: `${field} must be a valid HTTP or HTTPS link.` };
    }
  } catch {
    return { error: `${field} must be a valid HTTP or HTTPS link.` };
  }
  return { value: trimmed };
}

function validateProjects(body) {
  if (!Array.isArray(body) || body.length > 30) {
    return { error: 'Projects must contain no more than 30 entries.' };
  }
  const projects = [];
  for (const [index, project] of body.entries()) {
    const label = `Project ${index + 1}`;
    if (!project || typeof project !== 'object' || Array.isArray(project)) {
      return { error: `Enter valid details for ${label.toLowerCase()}.` };
    }
    const fields = [
      ['title', 120, false],
      ['badge', 80, true],
      ['description', 600, false],
      ['details', 1500, true]
    ];
    const normalized = {};
    for (const [field, maxLength, allowEmpty] of fields) {
      if (typeof project[field] !== 'string') return { error: `Enter valid ${field} text for ${label.toLowerCase()}.` };
      normalized[field] = project[field].trim();
      if ((!allowEmpty && !normalized[field]) || normalized[field].length > maxLength) {
        const range = allowEmpty ? `no more than ${maxLength}` : `between 1 and ${maxLength}`;
        return { error: `${label} ${field} must be ${range} characters.` };
      }
    }
    if (!['web', 'ai-data', 'tools'].includes(project.category)) {
      return { error: `Choose a valid category for ${label.toLowerCase()}.` };
    }
    const link = validateHttpUrl(project.link, `${label} link`);
    if (link.error) return link;
    if (!Array.isArray(project.tech) || project.tech.length > 20) {
      return { error: `${label} must contain no more than 20 technologies.` };
    }
    const tech = [];
    for (const item of project.tech) {
      if (typeof item !== 'string' || !item.trim() || item.trim().length > 60) {
        return { error: `Each technology for ${label.toLowerCase()} must be 1–60 characters.` };
      }
      tech.push(item.trim());
    }
    projects.push({ ...normalized, category: project.category, link: link.value, tech });
  }
  return { value: projects };
}

function validateContact(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Provide contact details as an object.' };
  }
  const lengths = { intro: 300, email: 254, location: 160, phone: 40 };
  const contact = {};
  for (const [field, maxLength] of Object.entries(lengths)) {
    if (typeof body[field] !== 'string' || body[field].length > maxLength) {
      return { error: `${field} must be no more than ${maxLength} characters.` };
    }
    contact[field] = body[field].trim();
  }
  if (contact.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email)) {
    return { error: 'Enter a valid contact email address.' };
  }
  if (contact.phone && (!/^[+0-9().\-\s]+$/.test(contact.phone) || !/\d/.test(contact.phone))) {
    return { error: 'Enter a valid phone number.' };
  }
  const linkedin = validateHttpUrl(body.linkedin, 'LinkedIn URL');
  if (linkedin.error) return linkedin;
  const github = validateHttpUrl(body.github, 'GitHub URL');
  if (github.error) return github;
  return { value: { ...contact, linkedin: linkedin.value, github: github.value } };
}

function parseProfileImage(dataUrl) {
  if (typeof dataUrl !== 'string') return { error: 'Choose a JPEG, PNG, WebP, or AVIF image.' };
  const match = /^data:image\/(jpeg|png|webp|avif);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!match) return { error: 'Choose a JPEG, PNG, WebP, or AVIF image.' };

  const image = Buffer.from(match[2], 'base64');
  if (!image.length || image.length > MAX_IMAGE_BYTES || image.toString('base64') !== match[2]) {
    return { error: 'Images must be smaller than 3 MB and use a supported format.' };
  }

  let detectedType;
  let extension;
  if (image.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) {
    detectedType = 'jpeg';
    extension = '.jpg';
  } else if (image.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    detectedType = 'png';
    extension = '.png';
  } else if (
    image.length >= 12 &&
    image.toString('ascii', 0, 4) === 'RIFF' &&
    image.toString('ascii', 8, 12) === 'WEBP'
  ) {
    detectedType = 'webp';
    extension = '.webp';
  } else if (
    image.length >= 12 &&
    image.toString('ascii', 4, 8) === 'ftyp' &&
    ['avif', 'avis'].includes(image.toString('ascii', 8, 12))
  ) {
    detectedType = 'avif';
    extension = '.avif';
  }

  if (detectedType !== match[1]) return { error: 'The image data does not match its file type.' };
  return { image, extension };
}

async function initializeDatabase(pool, initialPassword) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existingAdmin = await client.query('SELECT id FROM public.admin_state WHERE id = 1');
    if (!existingAdmin.rowCount) {
      if (typeof initialPassword !== 'string' || !initialPassword.length || initialPassword.length > 128) {
        throw new Error('Set ADMIN_INITIAL_PASSWORD (1–128 characters) before the first startup.');
      }
      const password = hashPassword(initialPassword);
      await client.query(`
        INSERT INTO public.admin_state (id, password_salt, password_hash, must_change_password)
        VALUES (1, $1, $2, true)
      `, [password.salt, password.hash]);
    }

    await client.query(`
      INSERT INTO public.site_profile (id, name, location, headline, summary, profile_image)
      VALUES (1, $1, $2, $3, $4, NULL)
      ON CONFLICT (id) DO NOTHING
    `, [DEFAULT_PROFILE.name, DEFAULT_PROFILE.location, DEFAULT_PROFILE.headline, DEFAULT_PROFILE.summary]);

    const defaultSections = {
      skills: DEFAULT_SKILLS,
      projects: DEFAULT_PROJECTS,
      contact: DEFAULT_CONTACT
    };
    for (const [section, content] of Object.entries(defaultSections)) {
      await client.query(`
        INSERT INTO public.site_content (section, content_json)
        VALUES ($1, $2::jsonb)
        ON CONFLICT (section) DO NOTHING
      `, [section, JSON.stringify(content)]);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function createApp({
  pool = createPool(),
  uploadDirectory = process.env.UPLOAD_DIR ?? join(ROOT, 'data', 'uploads'),
  initialPassword = process.env.ADMIN_INITIAL_PASSWORD,
  secureCookies = process.env.NODE_ENV === 'production'
} = {}) {
  try {
    mkdirSync(uploadDirectory, { recursive: true, mode: 0o700 });
    await initializeDatabase(pool, initialPassword);
    initialPassword = undefined;
  } catch (error) {
    await pool.end();
    throw error;
  }

  const app = express();
  app.disable('x-powered-by');
  if (process.env.RENDER) app.set('trust proxy', 1);
  app.use(express.json({ limit: '5mb' }));
  app.use((request, response, next) => {
    response.set('X-Content-Type-Options', 'nosniff');
    response.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    response.set('X-Frame-Options', 'DENY');
    if (request.path.startsWith('/api/')) response.set('Cache-Control', 'no-store');
    next();
  });

  const failedLogins = new Map();
  function loginAllowed(ip) {
    const now = Date.now();
    const attempt = failedLogins.get(ip);
    if (!attempt || now - attempt.startedAt >= 60_000) {
      failedLogins.set(ip, { startedAt: now, count: 1 });
      return true;
    }
    if (attempt.count >= 5) return false;
    attempt.count += 1;
    return true;
  }

  function setSessionCookie(response, token) {
    const attributes = [
      `${SESSION_COOKIE}=${token}`,
      'HttpOnly',
      'Path=/',
      'SameSite=Strict',
      `Max-Age=${SESSION_LIFETIME_MS / 1000}`
    ];
    if (secureCookies) attributes.push('Secure');
    response.setHeader('Set-Cookie', attributes.join('; '));
  }

  async function issueSession(queryable = pool) {
    const token = randomBytes(32).toString('hex');
    const csrfToken = randomBytes(32).toString('hex');
    const expiresAt = Date.now() + SESSION_LIFETIME_MS;
    await queryable.query(`
      INSERT INTO public.admin_sessions (token_hash, csrf_token, expires_at)
      VALUES ($1, $2, $3)
    `, [digestToken(token), csrfToken, expiresAt]);
    return { token, csrfToken };
  }

  function clearSessionCookie(response) {
    const attributes = [`${SESSION_COOKIE}=`, 'HttpOnly', 'Path=/', 'SameSite=Strict', 'Max-Age=0'];
    if (secureCookies) attributes.push('Secure');
    response.setHeader('Set-Cookie', attributes.join('; '));
  }

  async function getSession(request) {
    const token = readCookie(request, SESSION_COOKIE);
    if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
    const now = Date.now();
    await pool.query('DELETE FROM public.admin_sessions WHERE expires_at <= $1', [now]);
    const result = await pool.query(`
      SELECT token_hash, csrf_token, expires_at
      FROM public.admin_sessions WHERE token_hash = $1 AND expires_at > $2
    `, [digestToken(token), now]);
    return result.rows[0] ?? null;
  }

  async function requireAdmin(request, response, next) {
    const session = await getSession(request);
    if (!session) {
      clearSessionCookie(response);
      return response.status(401).json({ error: 'Sign in to continue.' });
    }
    request.adminSession = session;
    return next();
  }

  function requireCsrf(request, response, next) {
    const origin = request.get('origin');
    if (origin) {
      let originHost;
      try {
        originHost = new URL(origin).host;
      } catch {
        return response.status(403).json({ error: 'Request origin is not allowed.' });
      }
      if (originHost.toLowerCase() !== request.get('host')?.toLowerCase()) {
        return response.status(403).json({ error: 'Request origin is not allowed.' });
      }
    }
    if (!tokensMatch(request.get('x-csrf-token'), request.adminSession.csrf_token)) {
      return response.status(403).json({ error: 'Refresh the admin page and try again.' });
    }
    return next();
  }

  async function requirePasswordRotation(response) {
    const result = await pool.query('SELECT must_change_password FROM public.admin_state WHERE id = 1');
    const admin = result.rows[0];
    if (admin.must_change_password) {
      response.status(403).json({
        code: 'PASSWORD_CHANGE_REQUIRED',
        error: 'Change the initial password before editing the portfolio.'
      });
      return true;
    }
    return false;
  }

  app.use('/vendor/particles.js', express.static(join(ROOT, 'node_modules', 'particles.js'), {
    dotfiles: 'deny',
    immutable: true,
    maxAge: '1y',
    fallthrough: false
  }));

  app.get('/', (request, response) => response.sendFile(join(ROOT, 'index (2).html')));
  app.get(['/adminpanel', '/adminpanel/'], (request, response) => response.sendFile(join(ROOT, 'adminpanel.html')));
  app.get('/admin', (request, response) => response.redirect(302, '/adminpanel'));
  app.get('/healthz', async (request, response) => {
    await pool.query('SELECT 1');
    response.json({ status: 'ok' });
  });

  app.use('/uploads', express.static(uploadDirectory, {
    dotfiles: 'deny',
    immutable: true,
    maxAge: '1y',
    fallthrough: false
  }));

  app.get('/api/content', async (request, response) => {
    const profileResult = await pool.query(`
      SELECT name, location, headline, summary, profile_image AS "profileImage"
      FROM public.site_profile WHERE id = 1
    `);
    const profile = profileResult.rows[0];
    if (!profile) throw new Error('The portfolio profile row is missing.');
    const sections = Object.fromEntries(
      (await pool.query('SELECT section, content_json FROM public.site_content')).rows
        .map(({ section, content_json }) => [section, content_json])
    );
    response.json({ ...profile, ...sections });
  });

  app.get('/api/admin/session', async (request, response) => {
    const session = await getSession(request);
    if (!session) return response.json({ authenticated: false });
    const result = await pool.query(`
      SELECT must_change_password AS "mustChangePassword"
      FROM public.admin_state WHERE id = 1
    `);
    const admin = result.rows[0];
    if (!admin) throw new Error('The admin state row is missing.');
    return response.json({
      authenticated: true,
      csrfToken: session.csrf_token,
      mustChangePassword: Boolean(admin.mustChangePassword)
    });
  });

  app.post('/api/admin/login', async (request, response) => {
    const ip = request.ip ?? request.socket.remoteAddress ?? 'unknown';
    if (!loginAllowed(ip)) {
      response.set('Retry-After', '60');
      return response.status(429).json({ error: 'Too many sign-in attempts. Try again in one minute.' });
    }
    const password = request.body?.password;
    if (typeof password !== 'string' || password.length > 128) {
      return response.status(400).json({ error: 'Enter your password.' });
    }

    const result = await pool.query(`
      SELECT password_salt, password_hash, must_change_password AS "mustChangePassword"
      FROM public.admin_state WHERE id = 1
    `);
    const admin = result.rows[0];
    if (!admin) throw new Error('The admin state row is missing.');
    if (!passwordMatches(password, admin.password_salt, admin.password_hash)) {
      return response.status(401).json({ error: 'The password was not accepted.' });
    }
    failedLogins.delete(ip);
    const session = await issueSession();
    setSessionCookie(response, session.token);
    return response.json({
      authenticated: true,
      csrfToken: session.csrfToken,
      mustChangePassword: Boolean(admin.mustChangePassword)
    });
  });

  app.post('/api/admin/logout', requireAdmin, requireCsrf, async (request, response) => {
    await pool.query('DELETE FROM public.admin_sessions WHERE token_hash = $1', [request.adminSession.token_hash]);
    clearSessionCookie(response);
    response.json({ ok: true });
  });

  app.post('/api/admin/change-password', requireAdmin, requireCsrf, async (request, response) => {
    const { currentPassword, newPassword } = request.body ?? {};
    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
      return response.status(400).json({ error: 'Enter your current and new passwords.' });
    }
    if (newPassword.length < 12 || newPassword.length > 128) {
      return response.status(400).json({ error: 'Choose a new password between 12 and 128 characters.' });
    }
    if (currentPassword === newPassword) {
      return response.status(400).json({ error: 'Choose a password different from your current one.' });
    }

    const result = await pool.query(`
      SELECT password_salt, password_hash
      FROM public.admin_state WHERE id = 1
    `);
    const admin = result.rows[0];
    if (!admin) throw new Error('The admin state row is missing.');
    if (!passwordMatches(currentPassword, admin.password_salt, admin.password_hash)) {
      return response.status(401).json({ error: 'Your current password was not accepted.' });
    }

    const password = hashPassword(newPassword);
    const client = await pool.connect();
    let session;
    try {
      await client.query('BEGIN');
      await client.query(`
        UPDATE public.admin_state
        SET password_salt = $1, password_hash = $2, must_change_password = false
        WHERE id = 1
      `, [password.salt, password.hash]);
      await client.query('DELETE FROM public.admin_sessions');
      session = await issueSession(client);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    setSessionCookie(response, session.token);
    response.json({ ok: true, csrfToken: session.csrfToken, mustChangePassword: false });
  });

  app.put('/api/admin/content', requireAdmin, requireCsrf, async (request, response) => {
    if (await requirePasswordRotation(response)) return;
    const { error, profile } = validateProfile(request.body);
    if (error) return response.status(400).json({ error });
    await pool.query(`
      UPDATE public.site_profile
      SET name = $1, location = $2, headline = $3, summary = $4
      WHERE id = 1
    `, [profile.name, profile.location, profile.headline, profile.summary]);
    response.json({ ok: true });
  });

  const sectionValidators = {
    skills: validateSkills,
    projects: validateProjects,
    contact: validateContact
  };
  for (const [section, validate] of Object.entries(sectionValidators)) {
    app.put(`/api/admin/${section}`, requireAdmin, requireCsrf, async (request, response) => {
      if (await requirePasswordRotation(response)) return;
      const { error, value } = validate(request.body);
      if (error) return response.status(400).json({ error });
      await pool.query(`
        INSERT INTO public.site_content (section, content_json) VALUES ($1, $2::jsonb)
        ON CONFLICT (section) DO UPDATE SET content_json = EXCLUDED.content_json
      `, [section, JSON.stringify(value)]);
      response.json({ ok: true });
    });
  }

  app.post('/api/admin/profile-image', requireAdmin, requireCsrf, async (request, response) => {
    if (await requirePasswordRotation(response)) return;
    const { error, image, extension } = parseProfileImage(request.body?.dataUrl);
    if (error) return response.status(400).json({ error });

    const filename = `${randomUUID()}${extension}`;
    const filePath = join(uploadDirectory, filename);
    writeFileSync(filePath, image, { flag: 'wx', mode: 0o600 });
    try {
      await pool.query('UPDATE public.site_profile SET profile_image = $1 WHERE id = 1', [`/uploads/${filename}`]);
    } catch (error) {
      unlinkSync(filePath);
      throw error;
    }
    response.json({ ok: true, profileImage: `/uploads/${filename}` });
  });

  app.delete('/api/admin/profile-image', requireAdmin, requireCsrf, async (request, response) => {
    if (await requirePasswordRotation(response)) return;
    await pool.query('UPDATE public.site_profile SET profile_image = NULL WHERE id = 1');
    response.json({ ok: true });
  });

  app.use((error, request, response, next) => {
    if (response.headersSent) return next(error);
    if (error.type === 'entity.too.large') return response.status(413).json({ error: 'Request body is too large.' });
    if (error.type === 'entity.parse.failed') return response.status(400).json({ error: 'Request body must be valid JSON.' });
    if (error.status === 404) return response.status(404).json({ error: 'Not found.' });
    console.error('Request failed.', error);
    return response.status(500).json({ error: 'The request could not be completed.' });
  });

  return { app, close: () => pool.end() };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('PORT must be a valid TCP port.');
  const { app, close } = await createApp();
  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`Portfolio listening on port ${server.address().port}`);
  });
  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    server.close(async () => {
      try {
        await close();
      } catch (error) {
        console.error('Failed to close PostgreSQL pool.', error.message);
        process.exitCode = 1;
      }
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
