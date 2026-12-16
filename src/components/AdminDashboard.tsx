import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowUpCircle,
  Award,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  Dumbbell,
  ExternalLink,
  Flame,
  Layers,
  ListChecks,
  LogOut,
  MessageSquare,
  RefreshCw,
  Ruler,
  Search,
  Shield,
  Sparkles,
  Star,
  Target,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import firestoreRulesText from '../../firestore.rules?raw';
import {
  APP_RELEASE_EVENT,
  AdminUserAccountSummary,
  AdminUserFullDetails,
  AppFeedbackItem,
  AppReleaseInfo,
  deleteFeedbackForAdmin,
  fetchAdminUserFullDetails,
  fetchAllFeedbackForAdmin,
  fetchAllUsersForAdmin,
  readLocalPublishedRelease,
  updateFeedbackStatusForAdmin,
} from '../services/firestoreSync';
import { getRankForStreak, RANK_TIERS } from '../utils/ranking';
import { formatTime12Hour } from '../services/localSync';
import { AdminNewUpdateModal } from './AdminNewUpdateModal';

interface AdminDashboardProps {
  adminEmail: string;
  adminUid: string;
  isDark: boolean;
  accessingUid: string | null;
  onAccessUserAccount: (user: AdminUserAccountSummary) => void;
  onSwitchToPersonal: () => void;
  onLogout: () => void;
  onPreviewAppUpdate?: (release: AppReleaseInfo) => void;
}

type InspectorTab = 'overview' | 'habits' | 'fitness' | 'goals' | 'activity';
type DirectoryFilter = 'all' | 'complete' | 'pending';

function formatShortDate(iso?: string): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function AdminDashboard({
  adminEmail,
  adminUid,
  isDark,
  accessingUid,
  onAccessUserAccount,
  onSwitchToPersonal,
  onLogout,
  onPreviewAppUpdate,
}: AdminDashboardProps) {
  const [users, setUsers] = useState<AdminUserAccountSummary[]>([]);
  const [loadingDirectory, setLoadingDirectory] = useState(true);
  const [directoryError, setDirectoryError] = useState<string | null>(null);
  const [directorySource, setDirectorySource] = useState<
    'cloud' | 'permission_denied' | 'offline' | 'error' | null
  >(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<DirectoryFilter>('all');

  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [detailsByUid, setDetailsByUid] = useState<Record<string, AdminUserFullDetails>>({});
  const [loadingDetailsUid, setLoadingDetailsUid] = useState<string | null>(null);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('overview');
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [rulesCopied, setRulesCopied] = useState(false);
  const [showRulesPreview, setShowRulesPreview] = useState(false);
  const [adminView, setAdminView] = useState<'directory' | 'feedback'>('directory');
  const [feedbackItems, setFeedbackItems] = useState<AppFeedbackItem[]>([]);
  const [loadingFeedback, setLoadingFeedback] = useState(false);
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);
  const [feedbackFilter, setFeedbackFilter] = useState<'all' | 'new' | 'reviewed'>('all');
  const [showNewUpdateModal, setShowNewUpdateModal] = useState(false);
  const [activeRelease, setActiveRelease] = useState<AppReleaseInfo | null>(() =>
    readLocalPublishedRelease()
  );

  useEffect(() => {
    const syncRelease = () => setActiveRelease(readLocalPublishedRelease());
    window.addEventListener(APP_RELEASE_EVENT, syncRelease);
    return () => window.removeEventListener(APP_RELEASE_EVENT, syncRelease);
  }, []);

  const handleCopyRules = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(firestoreRulesText);
      setRulesCopied(true);
      window.setTimeout(() => setRulesCopied(false), 2500);
    } catch {
      // Fallback for restricted iframe clipboard permissions: open preview and select text
      setShowRulesPreview(true);
      try {
        const el = document.createElement('textarea');
        el.value = firestoreRulesText;
        el.setAttribute('readonly', '');
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(el);
        if (ok) {
          setRulesCopied(true);
          window.setTimeout(() => setRulesCopied(false), 2500);
        }
      } catch {
        // User can copy directly from the opened rules box
      }
    }
  }, []);

  const loadDirectory = useCallback(async () => {
    setLoadingDirectory(true);
    setDirectoryError(null);
    const res = await fetchAllUsersForAdmin();
    setDirectorySource(res.source);
    if (res.source === 'cloud') {
      setUsers(res.users);
      setSelectedUid((prev) => {
        if (prev && res.users.some((u) => u.uid === prev)) return prev;
        return res.users[0]?.uid || null;
      });
    } else {
      if (res.users.length > 0) {
        setUsers(res.users);
        setSelectedUid((prev) => {
          if (prev && res.users.some((u) => u.uid === prev)) return prev;
          return res.users[0]?.uid || null;
        });
      }
      setDirectoryError(res.errorMessage || 'Unable to load user directory.');
    }
    setLoadingDirectory(false);
  }, []);

  const loadFeedback = useCallback(async () => {
    setLoadingFeedback(true);
    setFeedbackNotice(null);
    const res = await fetchAllFeedbackForAdmin();
    setFeedbackItems(res.items);
    if (res.source !== 'cloud' && res.errorMessage) {
      setFeedbackNotice(res.errorMessage);
    }
    setLoadingFeedback(false);
  }, []);

  useEffect(() => {
    void loadDirectory();
    void loadFeedback();
  }, [loadDirectory, loadFeedback]);

  const loadUserDetails = useCallback(async (uid: string, force = false) => {
    if (!uid) return;
    setDetailsError(null);
    if (!force && detailsByUid[uid]) {
      return;
    }
    setLoadingDetailsUid(uid);
    const res = await fetchAdminUserFullDetails(uid);
    if (res.source === 'cloud' && res.details) {
      setDetailsByUid((prev) => ({
        ...prev,
        [uid]: res.details!,
      }));
    } else {
      setDetailsError(res.errorMessage || 'Failed to load full account details.');
    }
    setLoadingDetailsUid((cur) => (cur === uid ? null : cur));
  }, [detailsByUid]);

  useEffect(() => {
    if (selectedUid) {
      void loadUserDetails(selectedUid);
    }
  }, [selectedUid, loadUserDetails]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (filterMode === 'complete' && !u.isProfileCreated) return false;
      if (filterMode === 'pending' && u.isProfileCreated) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
      );
    });
  }, [users, searchQuery, filterMode]);

  const selectedSummary = useMemo(
    () => users.find((u) => u.uid === selectedUid) || null,
    [users, selectedUid]
  );

  const selectedDetails = selectedUid ? detailsByUid[selectedUid] || null : null;

  const stats = useMemo(() => {
    const total = users.length;
    const completedProfiles = users.filter((u) => u.isProfileCreated).length;
    const onboarded = users.filter((u) => u.onboardingCompleted).length;
    const rankedUsers = users.filter((u) => (u.leaderboard?.rankPoints || 0) > 0).length;
    return { total, completedProfiles, onboarded, rankedUsers };
  }, [users]);

  const surface = isDark
    ? 'bg-[#131D33] border-blue-900/35 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const subSurface = isDark
    ? 'bg-[#0B1120] border-blue-900/30 text-slate-200'
    : 'bg-slate-50 border-slate-200 text-slate-800';
  const mutedText = isDark ? 'text-slate-400' : 'text-slate-500';

  const handleSelectUser = (uid: string) => {
    setSelectedUid(uid);
    setMobileInspectorOpen(true);
  };

  const inspectorPanel = (
    <div className={`rounded-2xl border flex flex-col min-h-0 h-full overflow-hidden ${surface}`}>
      {!selectedSummary ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
          <Users className={`w-10 h-10 mb-3 ${mutedText}`} />
          <p className="text-sm font-semibold">Select a user account</p>
          <p className={`text-xs mt-1 max-w-xs ${mutedText}`}>
            Choose any registered user from the directory to inspect their full profile, habits, workouts, goals, measurements, and activity logs.
          </p>
        </div>
      ) : (
        <>
          {/* Selected User Header */}
          <div
            className={`px-4 sm:px-5 py-4 border-b flex flex-wrap items-center justify-between gap-3 shrink-0 ${
              isDark ? 'border-blue-900/30' : 'border-slate-200'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-12 h-12 rounded-2xl border overflow-hidden flex items-center justify-center shrink-0 font-bold text-sm ${
                  isDark
                    ? 'bg-[#0B1120] border-blue-500/30 text-blue-300'
                    : 'bg-blue-50 border-blue-200 text-blue-700'
                }`}
              >
                {selectedSummary.avatarUrl ? (
                  <img
                    src={selectedSummary.avatarUrl}
                    alt={selectedSummary.displayName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  selectedSummary.displayName.slice(0, 2).toUpperCase()
                )}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <h2 className="text-base sm:text-lg font-bold truncate">
                    {selectedSummary.displayName}
                  </h2>
                  {selectedSummary.uid === adminUid && (
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border shrink-0 ${
                        isDark
                          ? 'bg-blue-500/15 border-blue-400/30 text-blue-300'
                          : 'bg-blue-50 border-blue-200 text-blue-700'
                      }`}
                    >
                      Admin
                    </span>
                  )}
                </div>
                <p className={`text-xs truncate ${mutedText}`}>
                  @{selectedSummary.username} · {selectedSummary.email || 'No email'}
                </p>
                <p className={`text-[11px] font-mono truncate mt-0.5 ${mutedText}`}>
                  UID: {selectedSummary.uid}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void loadUserDetails(selectedSummary.uid, true)}
                disabled={loadingDetailsUid === selectedSummary.uid}
                className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 ${
                  isDark
                    ? 'bg-[#0B1120] border-blue-900/40 hover:bg-blue-950/60 text-slate-200'
                    : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700'
                }`}
                title="Reload user data"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    loadingDetailsUid === selectedSummary.uid ? 'animate-spin' : ''
                  }`}
                />
                <span className="hidden sm:inline">Refresh</span>
              </button>

              <button
                type="button"
                onClick={() => onAccessUserAccount(selectedSummary)}
                disabled={accessingUid === selectedSummary.uid}
                className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 active:scale-[0.99] disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>
                  {accessingUid === selectedSummary.uid
                    ? 'Opening Account...'
                    : 'Access User Account'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setMobileInspectorOpen(false)}
                className={`lg:hidden p-2 rounded-xl border cursor-pointer ${
                  isDark
                    ? 'border-blue-900/40 text-slate-300 hover:bg-white/5'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
                aria-label="Close inspector"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Inspector Sub-tabs */}
          <div
            className={`px-4 py-2 border-b flex items-center gap-1.5 overflow-x-auto custom-scrollbar shrink-0 ${
              isDark ? 'border-blue-900/30 bg-[#0F172A]/60' : 'border-slate-200 bg-slate-50/70'
            }`}
          >
            {(
              [
                { id: 'overview', label: 'Overview & Settings', icon: User },
                { id: 'habits', label: 'Habits', icon: ListChecks },
                { id: 'fitness', label: 'Workouts & Body', icon: Dumbbell },
                { id: 'goals', label: 'Goals & Reminders', icon: Target },
                { id: 'activity', label: 'Rank & Activity', icon: Activity },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = inspectorTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setInspectorTab(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-blue-600 text-white'
                      : isDark
                      ? 'text-slate-300 hover:bg-white/5 hover:text-white'
                      : 'text-slate-600 hover:bg-white hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Inspector Body */}
          <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-5 space-y-4">
            {loadingDetailsUid === selectedSummary.uid && !selectedDetails ? (
              <div className="space-y-3 py-4">
                <div className={`h-24 rounded-xl animate-pulse ${isDark ? 'bg-slate-800/70' : 'bg-slate-200/70'}`} />
                <div className={`h-36 rounded-xl animate-pulse ${isDark ? 'bg-slate-800/70' : 'bg-slate-200/70'}`} />
                <div className={`h-36 rounded-xl animate-pulse ${isDark ? 'bg-slate-800/70' : 'bg-slate-200/70'}`} />
              </div>
            ) : detailsError && !selectedDetails ? (
              <div
                className={`rounded-xl border p-4 text-xs flex items-start gap-2.5 ${
                  isDark
                    ? 'bg-rose-950/30 border-rose-500/30 text-rose-300'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                }`}
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Unable to inspect full user records</p>
                  <p className="mt-1 opacity-90">{detailsError}</p>
                </div>
              </div>
            ) : selectedDetails ? (
              <>
                {/* Quick Collection Counts */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {[
                    {
                      label: 'Habits',
                      value: `${selectedDetails.activeTasks.length} (${selectedDetails.archivedTasks.length} arch)`,
                    },
                    { label: 'Workouts', value: String(selectedDetails.workouts.length) },
                    { label: 'Body Logs', value: String(selectedDetails.bodyMeasurements.length) },
                    {
                      label: 'Goals / Rem',
                      value: `${selectedDetails.goals.length} / ${selectedDetails.reminders.length}`,
                    },
                    { label: 'Activities', value: String(selectedDetails.activities.length) },
                  ].map((item) => (
                    <div key={item.label} className={`rounded-xl border px-3 py-2 ${subSurface}`}>
                      <div className={`text-[10px] font-bold uppercase tracking-wider ${mutedText}`}>
                        {item.label}
                      </div>
                      <div className="text-sm font-bold tabular-nums mt-0.5">{item.value}</div>
                    </div>
                  ))}
                </div>

                {inspectorTab === 'overview' && (
                  <div className="space-y-4">
                    <section className={`rounded-xl border p-4 ${subSurface}`}>
                      <h3 className="text-xs font-bold uppercase tracking-wider mb-3 flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-blue-500" />
                        <span>Profile &amp; Account Metadata</span>
                      </h3>
                      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                        {[
                          ['Display Name', selectedDetails.summary.displayName],
                          ['Username', `@${selectedDetails.summary.username}`],
                          [
                            'Full Name',
                            [selectedDetails.summary.firstName, selectedDetails.summary.lastName]
                              .filter(Boolean)
                              .join(' ') || '—',
                          ],
                          ['Email', selectedDetails.summary.email || '—'],
                          ['Date of Birth', selectedDetails.summary.dob || '—'],
                          ['Gender', selectedDetails.summary.gender || '—'],
                          [
                            'Height',
                            selectedDetails.summary.height
                              ? `${selectedDetails.summary.height} ${selectedDetails.summary.heightUnit || 'cm'}`
                              : '—',
                          ],
                          [
                            'Weight',
                            selectedDetails.summary.weight
                              ? `${selectedDetails.summary.weight} ${selectedDetails.summary.weightUnit || 'kg'}`
                              : '—',
                          ],
                          ['Auth Provider', selectedDetails.summary.authProvider],
                          [
                            'Profile / Onboarding',
                            `${selectedDetails.summary.isProfileCreated ? 'Profile Complete' : 'Incomplete'} · ${
                              selectedDetails.summary.onboardingCompleted ? 'Onboarded' : 'Pending Guide'
                            }`,
                          ],
                          ['Account Created', formatDateTime(selectedDetails.summary.accountCreatedAt || selectedDetails.summary.createdAt)],
                          ['Last Login', formatDateTime(selectedDetails.summary.lastLoginAt)],
                        ].map(([k, v]) => (
                          <div key={k} className="min-w-0">
                            <dt className={`text-[11px] ${mutedText}`}>{k}</dt>
                            <dd className="font-semibold truncate tabular-nums">{v}</dd>
                          </div>
                        ))}
                      </dl>
                    </section>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <section className={`rounded-xl border p-4 ${subSurface}`}>
                        <h3 className="text-xs font-bold uppercase tracking-wider mb-3">
                          Preferences
                        </h3>
                        {selectedDetails.preferences ? (
                          <dl className="space-y-2 text-xs">
                            {[
                              ['Theme', selectedDetails.preferences.selectedTheme],
                              ['Language', selectedDetails.preferences.selectedLanguage],
                              ['Alarm Tone', selectedDetails.preferences.alarmTone],
                              [
                                'Custom Ringtone',
                                selectedDetails.preferences.customRingtoneName || 'None',
                              ],
                              [
                                'Badge Reveal',
                                selectedDetails.preferences.selectedBadgeAnimation,
                              ],
                            ].map(([k, v]) => (
                              <div key={String(k)} className="flex items-center justify-between gap-2">
                                <dt className={mutedText}>{k}</dt>
                                <dd className="font-semibold truncate">{String(v || '—')}</dd>
                              </div>
                            ))}
                          </dl>
                        ) : (
                          <p className={`text-xs ${mutedText}`}>No custom preferences saved.</p>
                        )}
                      </section>

                      <section className={`rounded-xl border p-4 ${subSurface}`}>
                        <h3 className="text-xs font-bold uppercase tracking-wider mb-3 flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-rose-500" />
                          <span>Break Settings</span>
                        </h3>
                        {selectedDetails.breakSettings ? (
                          <div className="space-y-2 text-xs">
                            <div className="flex items-center justify-between">
                              <span className={mutedText}>Sunday Break</span>
                              <span className="font-semibold">
                                {selectedDetails.breakSettings.sundayBreakEnabled ? 'Enabled' : 'Disabled'}
                              </span>
                            </div>
                            <div>
                              <div className={`mb-1 ${mutedText}`}>
                                Break Dates ({selectedDetails.breakSettings.breakDates.length})
                              </div>
                              {selectedDetails.breakSettings.breakDates.length > 0 ? (
                                <div className="flex flex-wrap gap-1.5">
                                  {selectedDetails.breakSettings.breakDates.slice(0, 12).map((d) => (
                                    <span
                                      key={d}
                                      className={`px-2 py-0.5 rounded-md border font-mono text-[11px] ${
                                        isDark
                                          ? 'bg-[#131D33] border-blue-900/40'
                                          : 'bg-white border-slate-200'
                                      }`}
                                    >
                                      {d}
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <p className={mutedText}>None scheduled</p>
                              )}
                            </div>
                          </div>
                        ) : (
                          <p className={`text-xs ${mutedText}`}>Default break settings.</p>
                        )}
                      </section>
                    </div>
                  </div>
                )}

                {inspectorTab === 'habits' && (
                  <div className="space-y-4">
                    <section className={`rounded-xl border p-4 ${subSurface}`}>
                      <h3 className="text-xs font-bold uppercase tracking-wider mb-3">
                        Active Habits ({selectedDetails.activeTasks.length})
                      </h3>
                      {selectedDetails.activeTasks.length === 0 ? (
                        <p className={`text-xs ${mutedText}`}>No active habits.</p>
                      ) : (
                        <div className="space-y-2">
                          {selectedDetails.activeTasks.map((task) => {
                            const dateMap = selectedDetails.completions[task.id] || {};
                            const completedDates = Object.entries(dateMap)
                              .filter(([, done]) => Boolean(done))
                              .map(([d]) => d)
                              .sort()
                              .reverse();
                            return (
                              <div
                                key={task.id}
                                className={`rounded-xl border p-3 flex flex-wrap items-center justify-between gap-2 ${
                                  isDark ? 'bg-[#131D33] border-blue-900/30' : 'bg-white border-slate-200'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    {task.isStarred && (
                                      <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400 shrink-0" />
                                    )}
                                    <span className="text-sm font-semibold truncate">{task.title}</span>
                                  </div>
                                  <p className={`text-[11px] mt-0.5 tabular-nums ${mutedText}`}>
                                    Created {formatShortDate(task.createdAt)}
                                    {task.category ? ` · ${task.category}` : ''}
                                    {completedDates.length > 0
                                      ? ` · Last checked ${completedDates[0]}`
                                      : ' · No completions yet'}
                                  </p>
                                </div>
                                <div className="text-right shrink-0">
                                  <span className="text-xs font-bold tabular-nums text-blue-500">
                                    {completedDates.length} days
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </section>

                    {selectedDetails.archivedTasks.length > 0 && (
                      <section className={`rounded-xl border p-4 ${subSurface}`}>
                        <h3 className="text-xs font-bold uppercase tracking-wider mb-3">
                          Archived Habits ({selectedDetails.archivedTasks.length})
                        </h3>
                        <div className="space-y-2">
                          {selectedDetails.archivedTasks.map((task) => {
                            const count = Object.values(
                              selectedDetails.completions[task.id] || {}
                            ).filter(Boolean).length;
                            return (
                              <div
                                key={task.id}
                                className={`rounded-xl border p-2.5 flex items-center justify-between text-xs ${
                                  isDark ? 'bg-[#131D33] border-blue-900/20' : 'bg-white border-slate-200'
                                }`}
                              >
                                <span className="font-medium truncate">{task.title}</span>
                                <span className={`tabular-nums ${mutedText}`}>{count} completions</span>
                              </div>
                            );
                          })}
                        </div>
                      </section>
                    )}
                  </div>
                )}

                {inspectorTab === 'fitness' && (
                  <div className="space-y-4">
                    <section className={`rounded-xl border p-4 ${subSurface}`}>
                      <h3 className="text-xs font-bold uppercase tracking-wider mb-3 flex items-center gap-1.5">
                        <Dumbbell className="w-3.5 h-3.5 text-blue-500" />
                        <span>Workouts ({selectedDetails.workouts.length})</span>
                      </h3>
                      {selectedDetails.workouts.length === 0 ? (
                        <p className={`text-xs ${mutedText}`}>No workouts logged.</p>
                      ) : (
                        <div className="space-y-2.5">
                          {selectedDetails.workouts.map((w) => (
                            <div
                              key={w.id}
                              className={`rounded-xl border p-3 ${
                                isDark ? 'bg-[#131D33] border-blue-900/30' : 'bg-white border-slate-200'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 mb-1.5">
                                <span className="text-sm font-semibold truncate">
                                  {w.name || `Workout · ${w.date}`}
                                </span>
                                <span className={`text-xs tabular-nums ${mutedText}`}>
                                  {w.date} · {w.exercises.length} exercises
                                </span>
                              </div>
                              {w.exercises.length > 0 && (
                                <div className="space-y-1">
                                  {w.exercises.map((ex) => (
                                    <div
                                      key={ex.id}
                                      className={`text-xs flex items-center justify-between gap-2 py-0.5 ${mutedText}`}
                                    >
                                      <span className="truncate">
                                        {ex.completed ? '✓ ' : '○ '}
                                        {ex.name}
                                      </span>
                                      <span className="tabular-nums shrink-0">
                                        {ex.sets}×{ex.reps}
                                        {ex.weight ? ` @ ${ex.weight} kg` : ''}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </section>

                    <section className={`rounded-xl border p-4 ${subSurface}`}>
                      <h3 className="text-xs font-bold uppercase tracking-wider mb-3 flex items-center gap-1.5">
                        <Ruler className="w-3.5 h-3.5 text-emerald-500" />
                        <span>Body Measurements ({selectedDetails.bodyMeasurements.length})</span>
                      </h3>
                      {selectedDetails.bodyMeasurements.length === 0 ? (
                        <p className={`text-xs ${mutedText}`}>No body measurements logged.</p>
                      ) : (
                        <div className="space-y-2.5">
                          {selectedDetails.bodyMeasurements.map((m) => (
                            <div
                              key={m.id}
                              className={`rounded-xl border p-3 ${
                                isDark ? 'bg-[#131D33] border-blue-900/30' : 'bg-white border-slate-200'
                              }`}
                            >
                              <div className="flex items-center justify-between text-xs font-semibold mb-2">
                                <span className="tabular-nums">{m.date}</span>
                                <span className={mutedText}>Unit: {m.unit}</span>
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                                {Object.entries(m.measurements || {}).map(([part, val]) => (
                                  <div key={part} className="flex items-center justify-between gap-1">
                                    <span className={`truncate ${mutedText}`}>{part}</span>
                                    <span className="font-semibold tabular-nums">{val}</span>
                                  </div>
                                ))}
                              </div>
                              {m.notes && (
                                <p className={`text-[11px] mt-2 ${mutedText}`}>Notes: {m.notes}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  </div>
                )}

                {inspectorTab === 'goals' && (
                  <div className="space-y-4">
                    <section className={`rounded-xl border p-4 ${subSurface}`}>
                      <h3 className="text-xs font-bold uppercase tracking-wider mb-3 flex items-center gap-1.5">
                        <Target className="w-3.5 h-3.5 text-blue-500" />
                        <span>Goals ({selectedDetails.goals.length})</span>
                      </h3>
                      {selectedDetails.goals.length === 0 ? (
                        <p className={`text-xs ${mutedText}`}>No goals created.</p>
                      ) : (
                        <div className="space-y-2.5">
                          {selectedDetails.goals.map((g) => (
                            <div
                              key={g.id}
                              className={`rounded-xl border p-3 ${
                                isDark ? 'bg-[#131D33] border-blue-900/30' : 'bg-white border-slate-200'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-sm font-semibold truncate">{g.title}</span>
                                <span className="text-xs font-bold tabular-nums text-blue-500">
                                  {g.progress}%
                                </span>
                              </div>
                              <p className={`text-[11px] mt-0.5 ${mutedText}`}>
                                {g.category} · {g.priority} Priority · Target {g.targetDate} ·{' '}
                                {g.completed ? 'Completed' : 'In Progress'}
                              </p>
                              {g.description && (
                                <p className={`text-xs mt-1.5 ${mutedText}`}>{g.description}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </section>

                    <section className={`rounded-xl border p-4 ${subSurface}`}>
                      <h3 className="text-xs font-bold uppercase tracking-wider mb-3 flex items-center gap-1.5">
                        <Bell className="w-3.5 h-3.5 text-amber-500" />
                        <span>Reminders ({selectedDetails.reminders.length})</span>
                      </h3>
                      {selectedDetails.reminders.length === 0 ? (
                        <p className={`text-xs ${mutedText}`}>No reminders set.</p>
                      ) : (
                        <div className="space-y-2">
                          {selectedDetails.reminders.map((r) => (
                            <div
                              key={r.id}
                              className={`rounded-xl border p-3 flex items-center justify-between gap-3 ${
                                isDark ? 'bg-[#131D33] border-blue-900/30' : 'bg-white border-slate-200'
                              }`}
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-medium truncate">
                                  {r.text || r.taskName || 'Reminder'}
                                </p>
                                <p className={`text-[11px] tabular-nums ${mutedText}`}>
                                  {!r.date && !r.time
                                    ? 'No date & time'
                                    : `${r.date || '—'} · ${r.time ? formatTime12Hour(r.time) : 'No time'}`}
                                </p>
                              </div>
                              <span
                                className={`text-[11px] font-semibold shrink-0 ${
                                  r.completed ? 'text-emerald-500' : mutedText
                                }`}
                              >
                                {r.completed ? 'Completed' : 'Active'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  </div>
                )}

                {inspectorTab === 'activity' && (
                  <div className="space-y-4">
                    <section className={`rounded-xl border p-4 ${subSurface}`}>
                      <h3 className="text-xs font-bold uppercase tracking-wider mb-3 flex items-center gap-1.5">
                        <Award className="w-3.5 h-3.5 text-amber-500" />
                        <span>Ranking &amp; Streaks</span>
                      </h3>
                      {(() => {
                        const rs = selectedDetails.rankingStats;
                        const rankPoints = Number(rs?.rankPoints || 0);
                        const tier =
                          RANK_TIERS.find((t) => t.id === rs?.currentRank) ||
                          getRankForStreak(rankPoints);
                        const unlockedEntries = Object.entries(
                          (rs?.unlockedBadges as Record<string, string>) || {}
                        );
                        return (
                          <div className="space-y-3">
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                              {[
                                ['Current Rank', tier ? `${tier.emoji} ${tier.name}` : 'No Rank'],
                                ['Rank Points', `${rankPoints} Pts`],
                                ['Current Streak', `${Number(rs?.currentStreak || 0)}d`],
                                ['Longest Streak', `${Number(rs?.longestStreak || 0)}d`],
                              ].map(([k, v]) => (
                                <div
                                  key={k}
                                  className={`rounded-lg border px-2.5 py-2 ${
                                    isDark
                                      ? 'bg-[#131D33] border-blue-900/30'
                                      : 'bg-white border-slate-200'
                                  }`}
                                >
                                  <div className={`text-[10px] ${mutedText}`}>{k}</div>
                                  <div className="font-bold tabular-nums mt-0.5">{v}</div>
                                </div>
                              ))}
                            </div>
                            <div className="text-xs">
                              <span className={mutedText}>Unlocked Rank Badges: </span>
                              <span className="font-semibold tabular-nums">
                                {unlockedEntries.length} / {RANK_TIERS.length}
                              </span>
                            </div>
                          </div>
                        );
                      })()}
                    </section>

                    <section className={`rounded-xl border p-4 ${subSurface}`}>
                      <h3 className="text-xs font-bold uppercase tracking-wider mb-3 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-purple-400" />
                        <span>Achievements ({Object.keys(selectedDetails.achievements).length})</span>
                      </h3>
                      {Object.keys(selectedDetails.achievements).length === 0 ? (
                        <p className={`text-xs ${mutedText}`}>No achievement records synced yet.</p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {Object.values(selectedDetails.achievements).map((ach) => (
                            <div
                              key={ach.id}
                              className={`rounded-xl border p-2.5 text-xs ${
                                isDark ? 'bg-[#131D33] border-blue-900/30' : 'bg-white border-slate-200'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold truncate">{ach.title}</span>
                                <span
                                  className={`text-[10px] font-bold shrink-0 ${
                                    ach.unlocked ? 'text-emerald-500' : mutedText
                                  }`}
                                >
                                  {ach.unlocked ? 'Unlocked' : 'Locked'}
                                </span>
                              </div>
                              <p className={`text-[11px] mt-0.5 line-clamp-2 ${mutedText}`}>
                                {ach.description}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>

                    <section className={`rounded-xl border p-4 ${subSurface}`}>
                      <h3 className="text-xs font-bold uppercase tracking-wider mb-3 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-blue-500" />
                        <span>Recent Activity Log ({selectedDetails.activities.length})</span>
                      </h3>
                      {selectedDetails.activities.length === 0 ? (
                        <p className={`text-xs ${mutedText}`}>No activity logged yet.</p>
                      ) : (
                        <div className="space-y-1.5 max-h-72 overflow-y-auto custom-scrollbar pr-1">
                          {selectedDetails.activities.slice(0, 60).map((act) => (
                            <div
                              key={act.id}
                              className={`rounded-lg border px-3 py-2 text-xs flex items-center justify-between gap-3 ${
                                isDark ? 'bg-[#131D33] border-blue-900/20' : 'bg-white border-slate-200'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="font-medium truncate">{act.description}</div>
                                <div className={`text-[10px] ${mutedText}`}>
                                  {act.activityType} · {act.date}
                                </div>
                              </div>
                              <span className={`text-[10px] tabular-nums shrink-0 ${mutedText}`}>
                                {formatDateTime(act.createdAt)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  </div>
                )}
              </>
            ) : null}
          </div>
        </>
      )}
    </div>
  );

  return (
    <div
      className={`min-h-[100dvh] lg:h-[100dvh] w-full flex flex-col lg:overflow-hidden transition-colors duration-300 ${
        isDark ? 'bg-[#0B1120] text-slate-100' : 'bg-neutral-50 text-slate-900'
      }`}
    >
      {/* Admin Top Header */}
      <header
        className={`w-full px-4 sm:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 border-b flex flex-wrap items-center justify-between gap-3 shrink-0 ${
          isDark ? 'bg-[#0B1120] border-blue-900/35' : 'bg-white border-slate-200'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center border shrink-0 ${
              isDark
                ? 'bg-blue-500/15 border-blue-400/30 text-blue-400'
                : 'bg-blue-50 border-blue-200 text-blue-600'
            }`}
          >
            <Shield className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-sm sm:text-base font-bold tracking-tight truncate">
                TaskMaster Admin Console
              </h1>
            </div>
            <p className={`text-[11px] truncate ${mutedText}`}>
              Signed in as {adminEmail} · Full directory &amp; user account access
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setAdminView('directory')}
            className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
              adminView === 'directory'
                ? 'bg-[#284A8A] border-blue-400 text-white'
                : isDark
                ? 'bg-[#131D33] border-blue-900/40 hover:bg-[#1A2846] text-slate-200'
                : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Users</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setAdminView('feedback');
              void loadFeedback();
            }}
            className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
              adminView === 'feedback'
                ? 'bg-[#284A8A] border-blue-400 text-white'
                : isDark
                ? 'bg-[#131D33] border-blue-900/40 hover:bg-[#1A2846] text-slate-200'
                : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Review Feedback</span>
            {feedbackItems.filter((f) => f.status === 'new').length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-500 text-white">
                {feedbackItems.filter((f) => f.status === 'new').length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowNewUpdateModal(true)}
            className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
              isDark
                ? 'bg-[#131D33] border-blue-900/40 hover:bg-[#1A2846] text-blue-300'
                : 'bg-blue-50 border-blue-200 hover:bg-blue-100 text-blue-700'
            }`}
          >
            <ArrowUpCircle className="w-3.5 h-3.5" />
            <span>New Update</span>
            {activeRelease && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-600 text-white">
                v{activeRelease.version}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onSwitchToPersonal}
            className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
              isDark
                ? 'bg-[#131D33] border-blue-900/40 hover:bg-[#1A2846] text-slate-200'
                : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700'
            }`}
          >
            <Layers className="w-3.5 h-3.5 text-blue-500" />
            <span>My Workspace</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className={`px-3 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
              isDark
                ? 'bg-rose-950/30 border-rose-500/30 hover:bg-rose-950/50 text-rose-300'
                : 'bg-rose-50 border-rose-200 hover:bg-rose-100 text-rose-700'
            }`}
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Log Out</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 lg:min-h-0 max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 flex flex-col gap-4 lg:overflow-hidden">
        {/* Global KPI Summary */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 shrink-0">
          {[
            { label: 'Total Accounts', value: stats.total, icon: Users },
            { label: 'Completed Profiles', value: stats.completedProfiles, icon: CheckCircle2 },
            { label: 'Onboarded Users', value: stats.onboarded, icon: Sparkles },
            { label: 'Active Ranked Users', value: stats.rankedUsers, icon: Flame },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className={`rounded-2xl border px-4 py-3 flex items-center justify-between gap-3 ${surface}`}
              >
                <div>
                  <div className={`text-[11px] font-semibold uppercase tracking-wider ${mutedText}`}>
                    {card.label}
                  </div>
                  <div className="text-xl font-bold tabular-nums mt-0.5">{card.value}</div>
                </div>
                <Icon className={`w-5 h-5 shrink-0 ${isDark ? 'text-blue-400' : 'text-blue-600'}`} />
              </div>
            );
          })}
        </div>

        {/* Permission / Sync Error Banner */}
        {directoryError && (
          <div
            role="alert"
            className={`rounded-2xl border px-4 py-3 text-xs flex flex-col gap-3 shrink-0 ${
              isDark
                ? 'bg-rose-950/35 border-rose-500/35 text-rose-200'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="font-semibold">
                    {directorySource === 'permission_denied'
                      ? 'Firestore Admin Access Blocked'
                      : 'Unable to Load User Accounts'}
                  </p>
                  <p className="mt-0.5 opacity-90">{directoryError}</p>
                  {directorySource === 'permission_denied' && (
                    <div className="mt-2 space-y-1 opacity-90">
                      <ol className="list-decimal list-inside space-y-0.5">
                        <li>
                          Click <span className="font-semibold">Copy Rules</span> below.
                        </li>
                        <li>
                          Click <span className="font-semibold">Open Firebase Rules</span> and choose the Google account that owns project <span className="font-mono font-semibold">taskmaster-com</span> (if your browser opens a different Google account, switch accounts — e.g. <span className="font-mono">cyberelites03@gmail.com</span>).
                        </li>
                        <li>
                          Replace the Firestore Rules editor contents, click <span className="font-semibold">Publish</span>, then return here and click <span className="font-semibold">Retry</span>.
                        </li>
                      </ol>
                    </div>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {directorySource === 'permission_denied' && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleCopyRules()}
                      className={`px-3 py-1.5 rounded-lg border font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                        isDark
                          ? 'bg-[#0B1120] border-rose-400/35 text-rose-100 hover:bg-rose-900/40'
                          : 'bg-white border-rose-300 text-rose-800 hover:bg-rose-100'
                      }`}
                    >
                      {rulesCopied ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{rulesCopied ? 'Copied Rules' : 'Copy Rules'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowRulesPreview((prev) => !prev)}
                      className={`px-3 py-1.5 rounded-lg border font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                        isDark
                          ? 'bg-[#0B1120] border-rose-400/35 text-rose-100 hover:bg-rose-900/40'
                          : 'bg-white border-rose-300 text-rose-800 hover:bg-rose-100'
                      }`}
                    >
                      <Code2 className="w-3.5 h-3.5" />
                      <span>{showRulesPreview ? 'Hide Rules' : 'View Rules'}</span>
                    </button>
                    <a
                      href="https://accounts.google.com/AccountChooser?continue=https%3A%2F%2Fconsole.firebase.google.com%2Fproject%2Ftaskmaster-com%2Ffirestore%2Frules"
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`px-3 py-1.5 rounded-lg border font-semibold flex items-center gap-1.5 transition-colors ${
                        isDark
                          ? 'bg-[#0B1120] border-rose-400/35 text-rose-100 hover:bg-rose-900/40'
                          : 'bg-white border-rose-300 text-rose-800 hover:bg-rose-100'
                      }`}
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open Firebase Rules</span>
                    </a>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => void loadDirectory()}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold cursor-pointer shrink-0"
                >
                  Retry
                </button>
              </div>
            </div>

            {directorySource === 'permission_denied' && showRulesPreview && (
              <div
                className={`rounded-xl border p-2.5 ${
                  isDark
                    ? 'bg-[#0B1120] border-rose-400/25 text-slate-200'
                    : 'bg-white border-rose-200 text-slate-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-[11px] font-semibold">
                    firestore.rules (Project: taskmaster-com)
                  </span>
                  <span className={`text-[10px] ${mutedText}`}>
                    Select all &amp; paste into Firebase Console → Firestore Database → Rules
                  </span>
                </div>
                <textarea
                  readOnly
                  value={firestoreRulesText}
                  onFocus={(e) => e.currentTarget.select()}
                  aria-label="Updated firestore.rules content"
                  className={`w-full h-40 rounded-lg border p-2 font-mono text-[11px] leading-relaxed outline-none resize-y ${
                    isDark
                      ? 'bg-[#070B14] border-blue-900/40 text-slate-200'
                      : 'bg-slate-50 border-slate-200 text-slate-800'
                  }`}
                />
              </div>
            )}
          </div>
        )}

        {adminView === 'feedback' ? (
          <section
            className={`flex-1 min-h-0 rounded-2xl border flex flex-col overflow-hidden ${surface}`}
          >
            <div
              className={`p-4 border-b flex flex-wrap items-center justify-between gap-3 shrink-0 ${
                isDark ? 'border-blue-900/30' : 'border-slate-200'
              }`}
            >
              <div>
                <h2 className="text-sm sm:text-base font-bold flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-blue-500" />
                  <span>Review User Feedback ({feedbackItems.length})</span>
                </h2>
                <p className={`text-[11px] mt-0.5 ${mutedText}`}>
                  Messages submitted by users from About TaskMaster → Send Feedback
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'all', label: `All (${feedbackItems.length})` },
                    {
                      id: 'new',
                      label: `New (${feedbackItems.filter((f) => f.status === 'new').length})`,
                    },
                    {
                      id: 'reviewed',
                      label: `Reviewed (${feedbackItems.filter((f) => f.status === 'reviewed').length})`,
                    },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFeedbackFilter(f.id)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      feedbackFilter === f.id
                        ? 'bg-blue-600 text-white'
                        : isDark
                        ? 'bg-[#0B1120] text-slate-400 hover:text-white'
                        : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => void loadFeedback()}
                  disabled={loadingFeedback}
                  className={`px-2.5 py-1 rounded-lg border text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                    isDark
                      ? 'bg-[#0B1120] border-blue-900/40 hover:bg-blue-950/60 text-slate-200'
                      : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingFeedback ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>
            </div>

            {feedbackNotice && (
              <div
                className={`mx-4 mt-3 rounded-xl border px-3 py-2 text-[11px] shrink-0 ${
                  isDark
                    ? 'bg-amber-950/30 border-amber-500/30 text-amber-200'
                    : 'bg-amber-50 border-amber-200 text-amber-800'
                }`}
              >
                {feedbackNotice}
              </div>
            )}

            <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-3">
              {loadingFeedback ? (
                <div className={`py-12 text-center text-xs ${mutedText}`}>
                  Loading user feedback...
                </div>
              ) : feedbackItems.filter((item) =>
                  feedbackFilter === 'all' ? true : item.status === feedbackFilter
                ).length === 0 ? (
                <div className="py-12 text-center">
                  <MessageSquare className={`w-8 h-8 mx-auto mb-2 ${mutedText}`} />
                  <p className="text-xs font-semibold">No feedback submissions found</p>
                  <p className={`text-[11px] mt-1 ${mutedText}`}>
                    User feedback submitted in About TaskMaster will appear here for review.
                  </p>
                </div>
              ) : (
                feedbackItems
                  .filter((item) =>
                    feedbackFilter === 'all' ? true : item.status === feedbackFilter
                  )
                  .map((item) => {
                    const isReviewed = item.status === 'reviewed';
                    return (
                      <div
                        key={item.id}
                        className={`rounded-xl border p-4 space-y-2.5 ${
                          isDark
                            ? 'bg-[#0B1120] border-blue-900/35'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                                item.category === 'bug'
                                  ? 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                                  : item.category === 'wrong_data'
                                  ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                                  : item.category === 'idea'
                                  ? 'bg-blue-500/15 text-blue-400 border border-blue-500/30'
                                  : isDark
                                  ? 'bg-slate-800 text-slate-300 border border-slate-700'
                                  : 'bg-slate-200 text-slate-700 border border-slate-300'
                              }`}
                            >
                              {item.category.replace('_', ' ').toUpperCase()}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                                isReviewed
                                  ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                                  : 'bg-blue-600/20 text-blue-400 border border-blue-500/30'
                              }`}
                            >
                              {isReviewed ? 'Reviewed' : 'New'}
                            </span>
                          </div>
                          <span className={`text-[11px] tabular-nums ${mutedText}`}>
                            {formatDateTime(item.createdAtIso)}
                          </span>
                        </div>

                        <p className="text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words">
                          {item.message}
                        </p>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-blue-900/20">
                          <span className={`text-[11px] ${mutedText}`}>
                            From: {item.email || (item.username ? `@${item.username}` : item.uid)}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={async () => {
                                const nextStatus = isReviewed ? 'new' : 'reviewed';
                                setFeedbackItems((prev) =>
                                  prev.map((x) =>
                                    x.id === item.id ? { ...x, status: nextStatus } : x
                                  )
                                );
                                await updateFeedbackStatusForAdmin(item, nextStatus);
                              }}
                              className={`px-3 py-1 rounded-lg border text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                                isReviewed
                                  ? isDark
                                    ? 'bg-[#131D33] border-blue-900/40 text-slate-300 hover:text-white'
                                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                                  : 'bg-emerald-600 hover:bg-emerald-500 border-emerald-500 text-white'
                              }`}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{isReviewed ? 'Mark New' : 'Mark Reviewed'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                setFeedbackItems((prev) => prev.filter((x) => x.id !== item.id));
                                await deleteFeedbackForAdmin(item);
                              }}
                              aria-label="Delete feedback"
                              className={`p-1.5 rounded-lg border text-rose-400 cursor-pointer transition-colors ${
                                isDark
                                  ? 'bg-[#131D33] border-rose-500/30 hover:bg-rose-950/40'
                                  : 'bg-white border-rose-200 hover:bg-rose-50'
                              }`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
              )}
            </div>
          </section>
        ) : (
          /* Directory + Inspector Split Grid */
          <div className="flex-1 lg:min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 lg:overflow-hidden">
          {/* Left: User Directory */}
          <section
            className={`lg:col-span-5 rounded-2xl border flex flex-col min-h-[420px] max-h-[68dvh] lg:max-h-none lg:min-h-0 overflow-hidden ${surface}`}
          >
            <div
              className={`p-3.5 border-b space-y-2.5 shrink-0 ${
                isDark ? 'border-blue-900/30' : 'border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold">User Accounts ({filteredUsers.length})</h2>
                <button
                  type="button"
                  onClick={() => void loadDirectory()}
                  disabled={loadingDirectory}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                    isDark
                      ? 'bg-[#0B1120] border-blue-900/40 hover:bg-blue-950/60 text-slate-200'
                      : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  <RefreshCw className={`w-3 h-3 ${loadingDirectory ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>

              <div className="relative">
                <Search className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${mutedText}`} />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search name, @username, email, or UID..."
                  className={`w-full rounded-xl border pl-9 pr-3 py-2 text-xs outline-none transition-colors ${
                    isDark
                      ? 'bg-[#0B1120] border-blue-900/40 text-white placeholder:text-slate-500 focus:border-blue-500'
                      : 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:border-blue-500'
                  }`}
                />
              </div>

              <div className="flex items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'complete', label: 'Profile Complete' },
                    { id: 'pending', label: 'Pending Setup' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilterMode(f.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                      filterMode === f.id
                        ? 'bg-blue-600 text-white'
                        : isDark
                        ? 'bg-[#0B1120] text-slate-400 hover:text-white'
                        : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto admin-scroll-area p-2.5 pr-1.5 space-y-2.5">
              {loadingDirectory ? (
                <div className="space-y-2 p-1">
                  {[1, 2, 3, 4].map((i) => (
                    <div
                      key={i}
                      className={`h-20 rounded-xl animate-pulse ${
                        isDark ? 'bg-slate-800/70' : 'bg-slate-200/70'
                      }`}
                    />
                  ))}
                </div>
              ) : filteredUsers.length === 0 ? (
                <div className="py-12 text-center px-4">
                  <Users className={`w-8 h-8 mx-auto mb-2 ${mutedText}`} />
                  <p className="text-xs font-semibold">No matching accounts found</p>
                  <p className={`text-[11px] mt-1 ${mutedText}`}>
                    Try clearing your search or refreshing the directory.
                  </p>
                </div>
              ) : (
                filteredUsers.map((user) => {
                  const isSelected = selectedUid === user.uid;
                  return (
                    <div
                      key={user.uid}
                      onClick={() => handleSelectUser(user.uid)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleSelectUser(user.uid);
                        }
                      }}
                      className={`rounded-xl border p-3 transition-all cursor-pointer ${
                        isSelected
                          ? isDark
                            ? 'bg-blue-600/15 border-blue-500/50'
                            : 'bg-blue-50 border-blue-400'
                          : isDark
                          ? 'bg-[#0B1120] border-blue-900/30 hover:border-blue-700/50'
                          : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-10 h-10 rounded-xl border overflow-hidden flex items-center justify-center shrink-0 text-xs font-bold ${
                              isDark
                                ? 'bg-[#131D33] border-blue-900/40 text-blue-300'
                                : 'bg-white border-slate-200 text-blue-700'
                            }`}
                          >
                            {user.avatarUrl ? (
                              <img
                                src={user.avatarUrl}
                                alt={user.displayName}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              user.displayName.slice(0, 2).toUpperCase()
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-semibold truncate">
                                {user.displayName}
                              </span>
                              {user.uid === adminUid && (
                                <span className="text-[10px] font-semibold text-blue-500 shrink-0">
                                  (You)
                                </span>
                              )}
                            </div>
                            <p className={`text-[11px] truncate ${mutedText}`}>
                              @{user.username} · {user.email || 'No email'}
                            </p>
                            <p className={`text-[11px] mt-0.5 tabular-nums truncate ${mutedText}`}>
                              {user.authProvider} ·{' '}
                              {user.leaderboard
                                ? `${user.leaderboard.rankPoints} Pts (${user.leaderboard.currentStreak}d)`
                                : '0 Pts'}{' '}
                              · Login {formatShortDate(user.lastLoginAt || user.updatedAt)}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onAccessUserAccount(user);
                          }}
                          disabled={accessingUid === user.uid}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold shrink-0 flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-60 ${
                            isDark
                              ? 'bg-blue-600 hover:bg-blue-500 text-white'
                              : 'bg-blue-600 hover:bg-blue-700 text-white'
                          }`}
                          title={`Open ${user.displayName}'s live TaskMaster account`}
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>{accessingUid === user.uid ? 'Opening...' : 'Access'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* Right: Desktop User Inspector */}
          <section className="hidden lg:block lg:col-span-7 min-h-0 overflow-hidden">
            {inspectorPanel}
          </section>
        </div>
        )}
      </main>

      {/* Mobile Full-screen Inspector Drawer */}
      {adminView === 'directory' && mobileInspectorOpen && selectedSummary && (
        <div className="fixed inset-0 z-50 lg:hidden bg-black/50 backdrop-blur-sm p-2.5 flex flex-col">
          <div className="flex-1 min-h-0">{inspectorPanel}</div>
        </div>
      )}

      <AdminNewUpdateModal
        isOpen={showNewUpdateModal}
        isDark={isDark}
        onClose={() => setShowNewUpdateModal(false)}
        onPreviewPopup={onPreviewAppUpdate}
      />
    </div>
  );
}
