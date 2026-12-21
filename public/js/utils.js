export function localTodayStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function localTimeStr() {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatDisplayDate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function shortWeekday(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short' });
}

export function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 3000);
}

export function openModal(title, htmlContent, onMount) {
  const backdrop = document.getElementById('modal-backdrop');
  const titleEl = document.getElementById('modal-title');
  const bodyEl = document.getElementById('modal-body');

  titleEl.textContent = title;
  bodyEl.innerHTML = htmlContent;
  backdrop.classList.remove('hidden');

  if (typeof onMount === 'function') {
    onMount(bodyEl);
  }
}

export function closeModal() {
  const backdrop = document.getElementById('modal-backdrop');
  backdrop.classList.add('hidden');
  document.getElementById('modal-body').innerHTML = '';
}

export function confirmAction(title, message, onConfirm) {
  openModal(
    title,
    `<p style="margin:0 0 16px">${esc(message)}</p>
     <div style="display:flex;justify-content:flex-end;gap:8px">
       <button type="button" class="btn" id="confirm-cancel">Cancel</button>
       <button type="button" class="btn btn-danger" id="confirm-ok">Confirm</button>
     </div>`,
    (body) => {
      body.querySelector('#confirm-cancel').addEventListener('click', closeModal);
      body.querySelector('#confirm-ok').addEventListener('click', async () => {
        closeModal();
        await onConfirm();
      });
    }
  );
}

let activeMenuEl = null;
export function closeActionMenu() {
  if (activeMenuEl) {
    activeMenuEl.remove();
    activeMenuEl = null;
  }
}

export function openActionMenu(anchorEl, items) {
  const wasSame = activeMenuEl && activeMenuEl.dataset.anchorId === anchorEl.dataset.menuAnchor;
  closeActionMenu();
  if (wasSame) return;

  const anchorId = anchorEl.dataset.menuAnchor || String(Math.random());
  anchorEl.dataset.menuAnchor = anchorId;

  const menu = document.createElement('div');
  menu.className = 'action-menu';
  menu.dataset.anchorId = anchorId;

  items.forEach((item) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `action-menu-item ${item.danger ? 'danger' : ''}`;
    btn.textContent = item.label;
    btn.addEventListener('click', () => {
      closeActionMenu();
      item.onClick();
    });
    menu.appendChild(btn);
  });

  document.body.appendChild(menu);
  activeMenuEl = menu;

  const rect = anchorEl.getBoundingClientRect();
  const menuRect = menu.getBoundingClientRect();
  const left = Math.max(8, Math.min(rect.right - menuRect.width, window.innerWidth - menuRect.width - 8));
  const spaceBelow = window.innerHeight - rect.bottom;
  const top =
    spaceBelow >= menuRect.height + 8
      ? rect.bottom + 4
      : Math.max(8, rect.top - menuRect.height - 4);

  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;

  const onOutside = (e) => {
    if (!menu.contains(e.target) && e.target !== anchorEl) {
      closeActionMenu();
      document.removeEventListener('click', onOutside, true);
    }
  };
  setTimeout(() => document.addEventListener('click', onOutside, true), 0);
}
