// Strova — entry point. Routes between Splash, Projects and Editor.
import { lockSafariGestures } from './js/input.js';
import { store, requestPersistence } from './js/store.js';
import { Projects } from './js/projects.js';
import { $, $$, modal, toast } from './js/ui.js';
import { checkRecovery } from './js/recovery.js';
import { maybeShowWhatsNew, markSeen } from './js/whatsnew.js';

lockSafariGestures();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  // Updates: check for a new version on launch, when the app comes back to the front, and every 30 min.
  // When a new version has taken over, offer a one-tap reload (your work is saved first).
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
    const check = () => reg.update().catch(() => {});
    document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
    setInterval(check, 30 * 60 * 1000);
  }).catch((e) => console.warn('SW failed', e));
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) showUpdateBanner(); });
}

function showUpdateBanner() {
  if (document.getElementById('update-banner')) return;
  const b = document.createElement('div'); b.id = 'update-banner';
  b.innerHTML = '<span>A new version of Strova is ready</span><button>Reload</button>';
  b.querySelector('button').onclick = async () => {
    b.querySelector('button').disabled = true;
    try { await app.editor?.save?.(); await app.studio?.save?.(true); } catch { /* reload anyway */ }
    location.reload();
  };
  document.body.append(b);
}

const app = {
  editor: null,
  maxTex: 4096,

  show(id) { $$('.screen').forEach((s) => s.classList.toggle('active', s.id === `screen-${id}`)); this.screen = id; },

  async showProjects(ws) {
    if (this.editor?.project) await this.editor.close();
    if (this.studio?.project) await this.studio.close();
    if (ws) this.projects.setWorkspace(ws);
    this.show('projects');
    this.projects.render();
    history.replaceState(null, '', '#projects');
  },

  // one shared promise: two callers at start-up (gallery + opening a project) used to build two editors, wiring every
  // editor button twice — menus then opened and instantly closed again
  getEditor() {
    if (this.editor) return Promise.resolve(this.editor);
    return this._editorP ??= import('./js/editor.js').then(({ Editor }) => {
      try { this.editor = new Editor(this); this.maxTex = this.editor.engine.g.maxTex; return this.editor; }
      catch (e) { this._editorP = null; console.error(e); toast('WebGL2 is required — update Safari'); throw e; }
    });
  },

  // 3D Studio: three.js and the studio load only when a 3D project is first opened.
  getStudio() {
    if (this.studio) return Promise.resolve(this.studio);
    return this._studioP ??= import('./js/s3d/studio.js').then(({ Studio3D }) => (this.studio = new Studio3D(this))).catch((e) => { this._studioP = null; throw e; });
  },

  async openProject(id) {
    const p = await store.getProject(id);
    if (p?.kind === '3d') {
      if (this.editor?.project) await this.editor.close();
      let st; try { st = await this.getStudio(); } catch (e) { console.error(e); toast('3D Studio needs WebGL — update Safari'); return this.showProjects(); }
      if (st.project) await st.close();
      this.show('studio3d');
      if (!(await st.open(id))) { this.showProjects(); return; }
      history.replaceState(null, '', `#p/${id}`);
      return;
    }
    if (this.studio?.project) await this.studio.close();
    const ed = await this.getEditor();
    if (ed.project) await ed.close();
    this.show('editor');
    if (!(await ed.open(id))) { this.showProjects(); return; }
    history.replaceState(null, '', `#p/${id}`);
  },
};
window.strova = app; // handy for debugging in Web Inspector

app.projects = new Projects(app);

$('#btn-get-started').onclick = async () => {
  await store.set('onboarded', true); markSeen();
  requestPersistence();
  app.showProjects();
};

$('#btn-signin').onclick = () => modal(`<h2>Sign in</h2>
  <p>Accounts aren’t available yet. Strova works fully offline and keeps every drawing on this iPad — nothing is uploaded.</p>
  <label class="f">Email</label><input type="email" placeholder="you@example.com" disabled>
  <div class="actions"><button class="btn-primary" data-close>Continue without account</button></div>`)
  .then(() => $('#btn-get-started').click());

// Save when the app is backgrounded (home gesture / app switcher).
document.addEventListener('visibilitychange', () => {
  if (document.hidden && app.editor?.project) { clearTimeout(app.editor.saveTimer); app.editor.save(); }
  if (document.hidden && app.studio?.project) { clearTimeout(app.studio.saveTimer); app.studio.save(true); }
});
addEventListener('pagehide', () => { if (app.editor?.project) app.editor.save(); if (app.studio?.project) app.studio.save(true); });

(async () => {
  const onboarded = await store.get('onboarded', false);
  const m = location.hash.match(/^#p\/(.+)$/);
  const recovered = onboarded ? await checkRecovery().catch((err) => { console.error(err); return null; }) : null;
  if (recovered) { app.projects.render(); app.openProject(recovered); }
  else if (onboarded && m) { app.projects.render(); app.openProject(m[1]); }
  else if (onboarded) app.showProjects();
  // else: splash stays visible
  maybeShowWhatsNew({ onboarded });
})();
