import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  createCashbackCountrySupervisor,
  getListCashbackCountrySupervisorsQueryKey,
  revokeCashbackCountrySupervisor,
  updateCashbackCountrySupervisor,
  useListCashbackCountrySupervisors,
  type CashbackCountrySupervisor,
  type CashbackCountrySupervisorCreateInput,
  type CashbackCountrySupervisorUpdateInput,
} from '@workspace/api-client-react';
import { Check, KeyRound, Pencil, Plus, ShieldOff, X } from 'lucide-react';

type Lang = 'ar' | 'en' | 'fr';
type Editor = CashbackCountrySupervisorUpdateInput & { password?: string };

const text: Record<Lang, Record<string, string>> = {
  ar: {
    title: 'إدارة المشرفين',
    subtitle: 'أنشئ مشرفاً ثانوياً وحدد الدولة التي يمكنه إدارتها.',
    name: 'اسم المشرف',
    email: 'البريد الإلكتروني',
    password: 'كلمة المرور',
    country: 'الدولة',
    algeria: 'الجزائر',
    libya: 'ليبيا',
    create: 'إنشاء حساب المشرف',
    saving: 'جارٍ الحفظ…',
    empty: 'لا يوجد مشرفون ثانويون.',
    active: 'مفعّل',
    inactive: 'معطّل',
    created: 'تاريخ الإنشاء',
    lastLogin: 'آخر تسجيل دخول',
    edit: 'تعديل',
    save: 'حفظ التغييرات',
    cancel: 'إلغاء',
    activate: 'تفعيل',
    deactivate: 'تعطيل',
    resetPassword: 'إعادة تعيين كلمة المرور',
    revoke: 'إلغاء الصلاحية',
    revokeConfirm: 'سيتم إيقاف دخول هذا المشرف مع الاحتفاظ بسجل الحساب. هل تريد المتابعة؟',
    loadError: 'تعذر تحميل قائمة المشرفين.',
    actionError: 'تعذر حفظ التغيير. تحقق من البريد وكلمة المرور.',
    createdSuccess: 'تم إنشاء حساب المشرف.',
    savedSuccess: 'تم تحديث بيانات المشرف.',
    revokedSuccess: 'تم إلغاء صلاحية المشرف.',
    chooseCountry: 'اختر الدولة',
  },
  en: {
    title: 'Country supervisors',
    subtitle: 'Create a secondary administrator and assign one country.',
    name: 'Supervisor name',
    email: 'Email address',
    password: 'Password',
    country: 'Country',
    algeria: 'Algeria',
    libya: 'Libya',
    create: 'Create supervisor',
    saving: 'Saving…',
    empty: 'No secondary supervisors yet.',
    active: 'Active',
    inactive: 'Disabled',
    created: 'Created',
    lastLogin: 'Last login',
    edit: 'Edit',
    save: 'Save changes',
    cancel: 'Cancel',
    activate: 'Enable',
    deactivate: 'Disable',
    resetPassword: 'Reset password',
    revoke: 'Revoke access',
    revokeConfirm: 'This disables sign-in but keeps account history. Continue?',
    loadError: 'Could not load the supervisor list.',
    actionError: 'Could not save the change. Check the email and password.',
    createdSuccess: 'Supervisor account created.',
    savedSuccess: 'Supervisor details updated.',
    revokedSuccess: 'Supervisor access revoked.',
    chooseCountry: 'Choose country',
  },
  fr: {
    title: 'Gestion des superviseurs',
    subtitle: 'Créez un administrateur secondaire et attribuez-lui un pays.',
    name: 'Nom du superviseur',
    email: 'Adresse e-mail',
    password: 'Mot de passe',
    country: 'Pays',
    algeria: 'Algérie',
    libya: 'Libye',
    create: 'Créer le superviseur',
    saving: 'Enregistrement…',
    empty: 'Aucun superviseur secondaire.',
    active: 'Actif',
    inactive: 'Désactivé',
    created: 'Créé le',
    lastLogin: 'Dernière connexion',
    edit: 'Modifier',
    save: 'Enregistrer',
    cancel: 'Annuler',
    activate: 'Activer',
    deactivate: 'Désactiver',
    resetPassword: 'Réinitialiser le mot de passe',
    revoke: 'Révoquer l’accès',
    revokeConfirm: 'La connexion sera désactivée, sans supprimer l’historique. Continuer ?',
    loadError: 'Impossible de charger les superviseurs.',
    actionError: 'Impossible d’enregistrer. Vérifiez l’e-mail et le mot de passe.',
    createdSuccess: 'Compte superviseur créé.',
    savedSuccess: 'Informations du superviseur mises à jour.',
    revokedSuccess: 'Accès du superviseur révoqué.',
    chooseCountry: 'Choisir un pays',
  },
};

const dateLabel = (value: number | null | undefined, lang: Lang) =>
  value ? new Date(value).toLocaleString(lang === 'ar' ? 'ar-DZ' : lang === 'fr' ? 'fr-FR' : 'en') : '—';

export function CountryAdminsPanel({ lang }: { lang: Lang }) {
  const t = text[lang];
  const queryClient = useQueryClient();
  const query = useListCashbackCountrySupervisors();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [country, setCountry] = useState<'Algeria' | 'Libya'>('Algeria');
  const [editing, setEditing] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Editor>({});
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: getListCashbackCountrySupervisorsQueryKey() });
  };
  const run = async (id: string, action: () => Promise<unknown>, success: string): Promise<boolean> => {
    setBusy(id);
    setError('');
    setMessage('');
    try {
      await action();
      await refresh();
      setMessage(success);
      return true;
    } catch {
      setError(t.actionError);
      return false;
    } finally {
      setBusy('');
    }
  };
  const create = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data: CashbackCountrySupervisorCreateInput = { name: name.trim(), email: email.trim(), password, country };
    const saved = await run('create', () => createCashbackCountrySupervisor(data), t.createdSuccess);
    if (saved) {
      setName('');
      setEmail('');
      setPassword('');
      setCountry('Algeria');
    }
  };
  const beginEdit = (supervisor: CashbackCountrySupervisor) => {
    setEditing(supervisor.uid);
    setEditForm({
      name: supervisor.name,
      email: supervisor.email,
      country: supervisor.country,
      active: supervisor.active,
      password: '',
    });
    setError('');
    setMessage('');
  };
  const saveEdit = (uid: string) => {
    const data: CashbackCountrySupervisorUpdateInput = {
      name: editForm.name,
      email: editForm.email,
      country: editForm.country,
      active: editForm.active,
      ...(editForm.password ? { password: editForm.password } : {}),
    };
    void run(uid, () => updateCashbackCountrySupervisor(uid, data), t.savedSuccess)
      .then((saved) => { if (saved) setEditing(null); });
  };
  const toggleActive = (supervisor: CashbackCountrySupervisor) =>
    void run(supervisor.uid, () => updateCashbackCountrySupervisor(supervisor.uid, {
      active: !supervisor.active,
    }), t.savedSuccess);
  const revoke = (supervisor: CashbackCountrySupervisor) => {
    if (!window.confirm(t.revokeConfirm)) return;
    void run(supervisor.uid, () => revokeCashbackCountrySupervisor(supervisor.uid), t.revokedSuccess);
  };

  return (
    <div className="ac-stack" dir={lang === 'ar' ? 'rtl' : 'ltr'} data-testid="country-supervisors-panel">
      <section className="ac-panel">
        <header className="ac-inline-title">
          <div><h2>{t.title}</h2><p>{t.subtitle}</p></div>
          <ShieldOff size={21} aria-hidden="true" />
        </header>
        {error && <p className="ac-danger" role="alert">{error}</p>}
        {message && <p role="status">{message}</p>}
        <form className="ac-settings-form" onSubmit={(event) => void create(event)} data-testid="form-create-country-supervisor">
          <label>{t.name}<input className="ac-input" required minLength={2} maxLength={100} value={name} onChange={(event) => setName(event.target.value)} /></label>
          <label>{t.email}<input className="ac-input" required type="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} /></label>
          <label>{t.password}<input className="ac-input" required type="password" minLength={12} maxLength={128} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
          <label>{t.country}<select className="ac-input" value={country} onChange={(event) => setCountry(event.target.value as 'Algeria' | 'Libya')}><option value="Algeria">{t.algeria}</option><option value="Libya">{t.libya}</option></select></label>
          <button className="ac-button ac-button-primary" type="submit" disabled={busy === 'create'}><Plus size={15}/>{busy === 'create' ? t.saving : t.create}</button>
        </form>
      </section>

      <section className="ac-panel">
        <header className="ac-inline-title"><div><h2>{t.title}</h2></div><span className="ac-counter">{query.data?.supervisors.length ?? 0}</span></header>
        {query.isLoading ? <div className="ac-empty">{t.saving}</div>
          : query.isError ? <div className="ac-empty" role="alert">{t.loadError}</div>
          : (query.data?.supervisors ?? []).length === 0 ? <div className="ac-empty">{t.empty}</div>
          : <div className="ac-history-list">{query.data?.supervisors.map((supervisor) => {
            const isEditing = editing === supervisor.uid;
            return <article className="ac-history-row" key={supervisor.uid} data-testid={`country-supervisor-${supervisor.uid}`}>
              <div>
                {isEditing ? <div className="ac-settings-form">
                  <label>{t.name}<input className="ac-input" value={String(editForm.name ?? '')} onChange={(event) => setEditForm({ ...editForm, name: event.target.value })}/></label>
                  <label>{t.email}<input className="ac-input" type="email" value={String(editForm.email ?? '')} onChange={(event) => setEditForm({ ...editForm, email: event.target.value })}/></label>
                  <label>{t.country}<select className="ac-input" value={String(editForm.country ?? 'Algeria')} onChange={(event) => setEditForm({ ...editForm, country: event.target.value as 'Algeria' | 'Libya' })}><option value="Algeria">{t.algeria}</option><option value="Libya">{t.libya}</option></select></label>
                  <label>{t.resetPassword}<input className="ac-input" type="password" minLength={12} maxLength={128} autoComplete="new-password" placeholder={t.password} value={String(editForm.password ?? '')} onChange={(event) => setEditForm({ ...editForm, password: event.target.value })}/></label>
                  <div className="ac-actions">
                    <button className="ac-button ac-button-primary" type="button" disabled={busy === supervisor.uid} onClick={() => saveEdit(supervisor.uid)}><Check size={15}/>{t.save}</button>
                    <button className="ac-button" type="button" onClick={() => setEditing(null)}><X size={15}/>{t.cancel}</button>
                  </div>
                </div> : <>
                  <b>{supervisor.name}</b>
                  <small>{supervisor.email} · {supervisor.country === 'Algeria' ? t.algeria : t.libya}</small>
                  <small>{t.created}: {dateLabel(supervisor.createdAt, lang)} · {t.lastLogin}: {dateLabel(supervisor.lastLoginAt, lang)}</small>
                </>}
              </div>
              <span className={`ac-status ${supervisor.active ? 'is-approved' : 'is-rejected'}`}>{supervisor.active ? t.active : t.inactive}</span>
              {!isEditing && <div className="ac-actions">
                <button className="ac-button" type="button" onClick={() => beginEdit(supervisor)}><Pencil size={14}/>{t.edit}</button>
                <button className="ac-button" type="button" disabled={busy === supervisor.uid} onClick={() => toggleActive(supervisor)}>{supervisor.active ? t.deactivate : t.activate}</button>
                {supervisor.active && <button className="ac-button" type="button" disabled={busy === supervisor.uid} onClick={() => revoke(supervisor)}><ShieldOff size={14}/>{t.revoke}</button>}
                {busy === supervisor.uid && <KeyRound size={15} aria-label={t.saving}/>}
              </div>}
            </article>;
          })}</div>}
      </section>
    </div>
  );
}
