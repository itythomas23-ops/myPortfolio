import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createApp } from '../server.js';

class MemoryPool {
  constructor({ adminExists = true, profile = null, sections = [] } = {}) {
    this.admin = adminExists
      ? { id: 1, password_salt: 'salt', password_hash: 'hash', must_change_password: true }
      : null;
    this.profile = profile;
    this.sections = new Map(sections);
    this.sessions = new Map();
    this.closed = false;
  }

  async connect() {
    return {
      query: (sql, values) => this.query(sql, values),
      release() {}
    };
  }

  async query(sql, values = []) {
    const statement = sql.replace(/\s+/g, ' ').trim();
    if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(statement)) return { rows: [], rowCount: 0 };
    if (statement === 'SELECT id FROM public.admin_state WHERE id = 1') {
      return { rows: this.admin ? [{ id: this.admin.id }] : [], rowCount: Number(Boolean(this.admin)) };
    }
    if (statement.startsWith('INSERT INTO public.admin_state')) {
      this.admin = {
        id: 1,
        password_salt: values[0],
        password_hash: values[1],
        must_change_password: true
      };
      return { rows: [], rowCount: 1 };
    }
    if (statement.startsWith('SELECT password_salt, password_hash, must_change_password')) {
      return { rows: this.admin ? [{
        password_salt: this.admin.password_salt,
        password_hash: this.admin.password_hash,
        mustChangePassword: this.admin.must_change_password
      }] : [], rowCount: Number(Boolean(this.admin)) };
    }
    if (statement.startsWith('SELECT must_change_password AS "mustChangePassword"')) {
      return { rows: this.admin ? [{ mustChangePassword: this.admin.must_change_password }] : [], rowCount: Number(Boolean(this.admin)) };
    }
    if (statement.startsWith('INSERT INTO public.admin_sessions')) {
      this.sessions.set(values[0], { token_hash: values[0], csrf_token: values[1], expires_at: values[2] });
      return { rows: [], rowCount: 1 };
    }
    if (statement.startsWith('DELETE FROM public.admin_sessions WHERE expires_at')) {
      for (const [hash, session] of this.sessions) {
        if (session.expires_at <= values[0]) this.sessions.delete(hash);
      }
      return { rows: [], rowCount: 0 };
    }
    if (statement.startsWith('SELECT token_hash, csrf_token, expires_at FROM public.admin_sessions')) {
      const session = this.sessions.get(values[0]);
      return {
        rows: session && session.expires_at > values[1] ? [session] : [],
        rowCount: Number(Boolean(session && session.expires_at > values[1]))
      };
    }
    if (statement === 'DELETE FROM public.admin_sessions') {
      this.sessions.clear();
      return { rows: [], rowCount: 1 };
    }
    if (statement.startsWith('INSERT INTO public.site_profile')) {
      this.profile ??= {
        id: 1,
        name: values[0],
        location: values[1],
        headline: values[2],
        summary: values[3],
        profile_image: null
      };
      return { rows: [], rowCount: 1 };
    }
    if (statement.startsWith('INSERT INTO public.site_content')) {
      if (!this.sections.has(values[0])) this.sections.set(values[0], JSON.parse(values[1]));
      return { rows: [], rowCount: 1 };
    }
    if (statement.startsWith('SELECT name, location, headline, summary, profile_image')) {
      const { name, location, headline, summary, profile_image } = this.profile;
      return {
        rows: [{ name, location, headline, summary, profileImage: profile_image }],
        rowCount: 1
      };
    }
    if (statement === 'SELECT section, content_json FROM public.site_content') {
      return {
        rows: [...this.sections].map(([section, content_json]) => ({ section, content_json })),
        rowCount: this.sections.size
      };
    }
    if (statement === 'SELECT 1') return { rows: [{ '?column?': 1 }], rowCount: 1 };
    throw new Error(`Unexpected SQL in test pool: ${statement}`);
  }

  async end() {
    this.closed = true;
  }
}

async function startServer(app) {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server;
}

test('initializes missing public content and preserves the GET /api/content response shape', async () => {
  const uploadDirectory = await mkdtemp(join(tmpdir(), 'portfolio-uploads-'));
  const pool = new MemoryPool();
  const { app, close } = await createApp({ pool, uploadDirectory });
  const server = await startServer(app);

  try {
    const homeResponse = await fetch(`http://127.0.0.1:${server.address().port}/`);
    assert.equal(homeResponse.status, 200);
    assert.match(await homeResponse.text(), /id="headerName"/);

    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/content`);
    assert.equal(response.status, 200);
    const content = await response.json();
    assert.equal(content.name, 'Thomas Itohowo Benson');
    assert.ok(Array.isArray(content.skills));
    assert.deepEqual(
      content.skills.find(({ title }) => title === 'Currently Learning')?.skills,
      ['React.js', 'TypeScript']
    );
    assert.ok(Array.isArray(content.projects));
    assert.equal(typeof content.contact.email, 'string');
    assert.equal(content.profileImage, null);

    const healthResponse = await fetch(`http://127.0.0.1:${server.address().port}/healthz`);
    assert.deepEqual(await healthResponse.json(), { status: 'ok' });
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    await close();
    await rm(uploadDirectory, { recursive: true, force: true });
  }
  assert.equal(pool.closed, true);
});

test('serves default public content without a database and explains admin is unavailable', async () => {
  const uploadDirectory = await mkdtemp(join(tmpdir(), 'portfolio-uploads-'));
  const { app, close } = await createApp({ pool: null, uploadDirectory });
  const server = await startServer(app);

  try {
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const response = await fetch(`${baseUrl}/api/content`);
    assert.equal(response.status, 200);
    const content = await response.json();
    assert.equal(content.name, 'Thomas Itohowo Benson');
    assert.equal(content.location, 'Nigeria');
    assert.equal(content.headline, 'Aspiring Frontend Developer');
    assert.ok(Array.isArray(content.skills));
    assert.ok(Array.isArray(content.projects));
    assert.deepEqual(content.projects.map(({ title }) => title), [
      'IBTHub.tech',
      'BizSabi AI',
      'SME Customer Segmentation'
    ]);
    assert.equal(content.projects[0].link, 'https://ibthub-tech.onrender.com/');
    assert.equal(typeof content.contact.email, 'string');

    const healthResponse = await fetch(`${baseUrl}/healthz`);
    assert.deepEqual(await healthResponse.json(), { status: 'ok' });

    const profileImageResponse = await fetch(`${baseUrl}/assets/profile-picture.png`);
    assert.equal(profileImageResponse.status, 200);
    assert.match(profileImageResponse.headers.get('content-type'), /image\/png/);

    const adminResponse = await fetch(`${baseUrl}/api/admin/session`);
    assert.equal(adminResponse.status, 503);
    assert.match((await adminResponse.json()).error, /requires a configured DATABASE_URL/);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    await close();
    await rm(uploadDirectory, { recursive: true, force: true });
  }
});

test('requires ADMIN_INITIAL_PASSWORD only when no admin record exists', async () => {
  const uploadDirectory = await mkdtemp(join(tmpdir(), 'portfolio-uploads-'));
  const pool = new MemoryPool({ adminExists: false });
  try {
    await assert.rejects(
      createApp({ pool, uploadDirectory, initialPassword: undefined }),
      /Set ADMIN_INITIAL_PASSWORD/
    );
    assert.equal(pool.closed, true);
  } finally {
    await rm(uploadDirectory, { recursive: true, force: true });
  }
});

test('does not overwrite existing profile or section content during initialization', async () => {
  const uploadDirectory = await mkdtemp(join(tmpdir(), 'portfolio-uploads-'));
  const profile = {
    id: 1,
    name: 'Existing Name',
    location: 'Existing Location',
    headline: 'Existing Headline',
    summary: 'Existing Summary',
    profile_image: '/uploads/existing.png'
  };
  const pool = new MemoryPool({
    profile,
    sections: [['projects', [{ title: 'Existing project' }]]]
  });
  const { app, close } = await createApp({ pool, uploadDirectory });
  const server = await startServer(app);

  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/content`);
    const content = await response.json();
    assert.equal(content.name, profile.name);
    assert.equal(content.profileImage, profile.profile_image);
    assert.deepEqual(content.projects, [{ title: 'Existing project' }]);
    assert.ok(Array.isArray(content.skills));
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    await close();
    await rm(uploadDirectory, { recursive: true, force: true });
  }
});

test('stores an admin password hash and persists a login session', async () => {
  const uploadDirectory = await mkdtemp(join(tmpdir(), 'portfolio-uploads-'));
  const pool = new MemoryPool({ adminExists: false });
  const password = 'a-secure-first-admin-password';
  const { app, close } = await createApp({ pool, uploadDirectory, initialPassword: password });
  const server = await startServer(app);

  try {
    assert.notEqual(pool.admin.password_hash, password);
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const loginResponse = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password })
    });
    assert.equal(loginResponse.status, 200);
    const login = await loginResponse.json();
    assert.equal(login.authenticated, true);
    assert.equal(login.mustChangePassword, true);
    assert.ok(login.csrfToken);

    const cookie = loginResponse.headers.get('set-cookie').split(';', 1)[0];
    const sessionResponse = await fetch(`${baseUrl}/api/admin/session`, {
      headers: { Cookie: cookie }
    });
    assert.deepEqual(await sessionResponse.json(), {
      authenticated: true,
      csrfToken: login.csrfToken,
      mustChangePassword: true
    });
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    await close();
    await rm(uploadDirectory, { recursive: true, force: true });
  }
});
