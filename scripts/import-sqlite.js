import { DatabaseSync } from 'node:sqlite';
import { resolve } from 'node:path';
import { createPool } from '../database.js';

const args = new Set(process.argv.slice(2));
const allowedArgs = new Set(['--apply', '--replace']);
for (const arg of args) {
  if (!allowedArgs.has(arg)) throw new Error(`Unknown option: ${arg}`);
}
if (args.has('--replace') && !args.has('--apply')) {
  throw new Error('--replace requires --apply.');
}

const sqlitePath = resolve(process.env.SQLITE_PATH ?? 'data/portfolio.sqlite');
const source = new DatabaseSync(sqlitePath, { readOnly: true });

try {
  const profile = source.prepare(`
    SELECT id, name, location, headline, summary, profile_image
    FROM site_profile WHERE id = 1
  `).get();
  if (!profile) throw new Error('The SQLite database has no site_profile row with id 1.');

  const sections = source.prepare(`
    SELECT section, content_json FROM site_content ORDER BY section
  `).all();
  for (const { content_json } of sections) JSON.parse(content_json);

  const admin = source.prepare(`
    SELECT id, password_salt, password_hash, must_change_password
    FROM admin_state WHERE id = 1
  `).get();
  const data = { profile, sections, admin };

  console.log(`SQLite source: ${sqlitePath}`);
  console.log(`Found profile: 1, content sections: ${sections.length}, admin credential: ${admin ? 'yes' : 'no'}`);

  if (!args.has('--apply')) {
    console.log('Dry run only. Re-run with --apply to import; --replace is required to overwrite existing Supabase rows.');
  } else {
    const pool = createPool();
    try {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const counts = await client.query(`
          SELECT
            (SELECT count(*) FROM public.admin_state) AS admins,
            (SELECT count(*) FROM public.admin_sessions) AS sessions,
            (SELECT count(*) FROM public.site_profile) AS profiles,
            (SELECT count(*) FROM public.site_content) AS sections
        `);
        const occupied = Object.values(counts.rows[0]).some((count) => Number(count) > 0);
        if (occupied && !args.has('--replace')) {
          throw new Error('Supabase already contains portfolio rows. Review the target or re-run with --replace to replace them.');
        }

        if (args.has('--replace')) {
          await client.query('DELETE FROM public.admin_sessions');
          await client.query('DELETE FROM public.admin_state');
          await client.query('DELETE FROM public.site_content');
          await client.query('DELETE FROM public.site_profile');
        }

        await client.query(`
          INSERT INTO public.site_profile (id, name, location, headline, summary, profile_image)
          VALUES ($1, $2, $3, $4, $5, $6)
        `, [
          data.profile.id,
          data.profile.name,
          data.profile.location,
          data.profile.headline,
          data.profile.summary,
          data.profile.profile_image
        ]);

        for (const { section, content_json } of data.sections) {
          await client.query(`
            INSERT INTO public.site_content (section, content_json)
            VALUES ($1, $2::jsonb)
          `, [section, content_json]);
        }

        if (data.admin) {
          await client.query(`
            INSERT INTO public.admin_state (id, password_salt, password_hash, must_change_password)
            VALUES ($1, $2, $3, $4)
          `, [
            data.admin.id,
            data.admin.password_salt,
            data.admin.password_hash,
            Boolean(data.admin.must_change_password)
          ]);
        }

        await client.query('COMMIT');
        console.log('SQLite portfolio data imported. Active admin sessions were not copied.');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    } finally {
      await pool.end();
    }
  }
} finally {
  source.close();
}
