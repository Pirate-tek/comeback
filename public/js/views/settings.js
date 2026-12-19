import { api } from '../api.js';
import { esc, showToast } from '../utils.js';

export async function renderSettings(container, { user, onUserUpdated, onLogout }) {
  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Settings</h1>
        <p class="page-subtitle">Account, timezone &amp; data portability</p>
      </div>
    </div>

    <div class="grid-2">
      <section class="card">
        <div class="card-header">
          <h2 class="card-title">Profile &amp; Timezone</h2>
        </div>
        <form id="profile-form" class="form-stack">
          <div class="form-group">
            <label for="s-email">Email</label>
            <input id="s-email" type="email" value="${esc(user.email)}" disabled />
          </div>
          <div class="form-group">
            <label for="s-name">Name</label>
            <input id="s-name" type="text" required value="${esc(user.name)}" />
          </div>
          <div class="form-group">
            <label for="s-tz">Timezone</label>
            <input id="s-tz" type="text" value="${esc(user.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone)}" />
          </div>
          <button type="submit" class="btn btn-primary">Save Profile</button>
        </form>
      </section>

      <section class="card">
        <div class="card-header">
          <h2 class="card-title">Data &amp; Session</h2>
        </div>
        <div class="form-stack">
          <p class="muted" style="margin:0">
            Export all your habits, completion history, tasks, and goals as a JSON backup.
          </p>
          <button type="button" id="export-btn" class="btn">Export JSON Backup</button>
          <hr style="border:none;border-top:1px solid var(--border);margin:6px 0" />
          <button type="button" id="logout-btn" class="btn btn-danger">Sign Out</button>
        </div>
      </section>
    </div>
  `;

  container.querySelector('#profile-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await api.updateMe({
        name: container.querySelector('#s-name').value.trim(),
        timezone: container.querySelector('#s-tz').value.trim(),
      });
      onUserUpdated(res.user);
      showToast('Profile saved', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  container.querySelector('#export-btn').addEventListener('click', async () => {
    try {
      const data = await api.exportData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `comeback-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Backup downloaded', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  container.querySelector('#logout-btn').addEventListener('click', onLogout);
}
