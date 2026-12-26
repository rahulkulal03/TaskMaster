import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  Camera, 
  Info, 
  ChevronRight, 
  X, 
  Check, 
  Volume2, 
  Square,
  Download,
  Music,
  Upload,
  Trash2,
  User,
  Award,
  Lock,
  Play,
  Calendar,
  ChevronLeft,
  LogOut,
  Crown,
  Trophy,
  RefreshCw,
  Users,
  Shield,
  MessageSquare,
  CheckCircle2,
  ArrowUpCircle,
  ShieldCheck
} from 'lucide-react';
import { format, startOfMonth, endOfMonth, startOfWeek, endOfWeek, eachDayOfInterval, addMonths, subMonths, isSameMonth } from 'date-fns';
import { ALARM_SOUNDS, APP_THEMES, LANGUAGES, BADGE_ANIMATION_STYLES, BadgeAnimationStyleId } from '../constants';
import { playAlarmSound, saveCustomRingtone, deleteCustomRingtone } from '../utils/audio';
import { Task, Completions, BreakSettings, LeaderboardEntry } from '../types';
import { RANK_TIERS, RankTier, PersistedRankingStats, calculateRankingState, sanitizeBreakDates, MAX_MONTHLY_BREAK_DAYS, getRankForStreak } from '../utils/ranking';
import { AnimatedBadge } from './AnimatedBadge';
import { AdminNewUpdateModal } from './AdminNewUpdateModal';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { compressAvatarDataUrl } from '../services/localSync';
import {
  APP_RELEASE_EVENT,
  APP_VERSION_EVENT,
  AppFeedbackItem,
  AppReleaseInfo,
  deleteFeedbackForAdmin,
  FeedbackCategory,
  fetchAllFeedbackForAdmin,
  fetchWorldLeaderboard,
  getInstalledAppVersion,
  readLocalPublishedRelease,
  sortWorldLeaderboard,
  submitAppFeedback,
  syncPublicLeaderboardEntry,
  updateFeedbackStatusForAdmin,
} from '../services/firestoreSync';

import { translateTerm } from '../translations';
import { capitalizeNameInput, formatPersonName } from '../utils/name';
import { APP_PERMISSIONS_EVENT, getDevicePermissions } from '../utils/permissions';
import { sanitizeAvatarUrl } from '../utils/urlSafety';

interface ProfileProps {
  isDark: boolean;
  theme?: string;
  onSelectTheme?: (themeId: string) => void;
  userData?: any;
  language: string;
  onUpdateProfile?: (updates: any) => void;
  setIsDark?: (dark: boolean) => void;
  tasks?: Task[];
  completions?: Completions;
  rankingStats?: PersistedRankingStats | null;
  breakSettings?: BreakSettings;
  onUpdateBreakSettings?: (next: BreakSettings) => void;
  badgeAnimationStyle?: BadgeAnimationStyleId;
  onSelectBadgeAnimation?: (styleId: BadgeAnimationStyleId) => void;
  onPreviewBadgeAnimation?: (styleId: BadgeAnimationStyleId, tier?: RankTier, unlockedDate?: string) => void;
  onReplayGuide?: () => void;
  authUser?: { id?: string; username: string; email: string; authProvider?: string } | null;
  onLogout?: () => void;
  isAdminAccount?: boolean;
  onOpenAdminConsole?: () => void;
  onPreviewAppUpdate?: (release: AppReleaseInfo) => void;
  onOpenPermissions?: (subView?: 'overview' | 'auto_update') => void;
}

export function Profile({
  isDark,
  theme,
  onSelectTheme,
  userData,
  language,
  onUpdateProfile,
  setIsDark,
  tasks,
  completions,
  rankingStats,
  breakSettings,
  onUpdateBreakSettings,
  badgeAnimationStyle,
  onSelectBadgeAnimation,
  onPreviewBadgeAnimation,
  onReplayGuide,
  authUser,
  onLogout,
  isAdminAccount,
  onOpenAdminConsole,
  onPreviewAppUpdate,
  onOpenPermissions
}: ProfileProps) {
  // User info state
  const [displayName, setDisplayName] = useState(formatPersonName(userData?.displayName || 'User'));
  const [firstName, setFirstName] = useState(formatPersonName(userData?.firstName || (userData?.displayName && userData.displayName !== 'Rahul K' ? userData.displayName.split(' ')[0] : '')));
  const [lastName, setLastName] = useState(formatPersonName(userData?.lastName || (userData?.displayName && userData.displayName !== 'Rahul K' ? userData.displayName.split(' ').slice(1).join(' ') : '')));
  const [dob, setDob] = useState(userData?.dob || '');
  const [height, setHeight] = useState(userData?.height || '');
  const [heightUnit, setHeightUnit] = useState<'cm' | 'ft'>(userData?.heightUnit || 'cm');
  const [weight, setWeight] = useState(userData?.weight || '');
  const [weightUnit, setWeightUnit] = useState<'kg' | 'lbs'>(userData?.weightUnit || 'kg');
  const [gender, setGender] = useState(userData?.gender || '');
  const [avatarUrl, setAvatarUrl] = useState<string>(sanitizeAvatarUrl(userData?.avatarUrl) || '');

  // Preferences
  const [selectedLanguage, setSelectedLanguage] = useState(language || 'en');
  const [selectedAlarm, setSelectedAlarm] = useState(() => {
    if (userData?.alarmSound) {
      if (userData.alarmSound === 'custom' || ALARM_SOUNDS.some(s => s.id === userData.alarmSound)) {
        return userData.alarmSound;
      }
    }
    return ALARM_SOUNDS[0]?.id || 'alarm_1';
  });

  // Custom audio state
  const [customSoundName, setCustomSoundName] = useState<string | null>(
    userData?.customRingtoneName ?? null
  );
  const customAudioInputRef = useRef<HTMLInputElement | null>(null);

  const [showEditModal, setShowEditModal] = useState(false);
  const [showThemeModal, setShowThemeModal] = useState(false);
  const [showLanguageModal, setShowLanguageModal] = useState(false);
  const [showAlarmModal, setShowAlarmModal] = useState(false);
  const [showAboutModal, setShowAboutModal] = useState(false);
  const [aboutTab, setAboutTab] = useState<'about' | 'feedback'>('about');
  const [feedbackCategory, setFeedbackCategory] = useState<FeedbackCategory>('bug');
  const [feedbackMessage, setFeedbackMessage] = useState('');
  const [feedbackSubmitting, setFeedbackSubmitting] = useState(false);
  const [feedbackSubmitted, setFeedbackSubmitted] = useState<{ syncedToCloud: boolean } | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [showReviewFeedbackModal, setShowReviewFeedbackModal] = useState(false);
  const [showNewUpdateModal, setShowNewUpdateModal] = useState(false);
  const [installedVersion, setInstalledVersion] = useState(() => getInstalledAppVersion());
  const [latestPublishedRelease, setLatestPublishedRelease] = useState<AppReleaseInfo | null>(() =>
    readLocalPublishedRelease()
  );
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSInstallGuide, setShowIOSInstallGuide] = useState(false);
  const [adminFeedbackItems, setAdminFeedbackItems] = useState<AppFeedbackItem[]>([]);
  const [adminFeedbackLoading, setAdminFeedbackLoading] = useState(false);
  const [adminFeedbackNotice, setAdminFeedbackNotice] = useState<string | null>(null);
  const [adminFeedbackFilter, setAdminFeedbackFilter] = useState<'all' | 'new' | 'reviewed'>('all');
  const [showBreakModal, setShowBreakModal] = useState(false);
  const [breakCalendarMonth, setBreakCalendarMonth] = useState<Date>(() => new Date());
  const [breakLimitNotice, setBreakLimitNotice] = useState(false);
  const [showRankModal, setShowRankModal] = useState(false);
  const [rankModalSection, setRankModalSection] = useState<'user_rank' | 'ranks'>('user_rank');
  const [leaderboardEntries, setLeaderboardEntries] = useState<LeaderboardEntry[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [leaderboardSource, setLeaderboardSource] = useState<'cloud' | 'permission_denied' | 'offline' | 'error' | null>(null);
  const [selectedBadgeTier, setSelectedBadgeTier] = useState<RankTier | null>(null);
  const [showRankInfo, setShowRankInfo] = useState(false);
  const [detailBadgeTier, setDetailBadgeTier] = useState<RankTier | null>(null);
  const [localBadgeAnim] = useState<BadgeAnimationStyleId>('cinematic_particle_reveal');

  // Edit form state
  const [editFirstName, setEditFirstName] = useState(firstName);
  const [editLastName, setEditLastName] = useState(lastName);
  const [editDob, setEditDob] = useState(dob);
  const [editHeight, setEditHeight] = useState(height);
  const [editHeightUnit, setEditHeightUnit] = useState<'cm' | 'ft'>(heightUnit);
  const [editWeight, setEditWeight] = useState(weight);
  const [editWeightUnit, setEditWeightUnit] = useState<'kg' | 'lbs'>(weightUnit);
  const [editGender, setEditGender] = useState(gender);
  const [editError, setEditError] = useState('');

  // Audio preview state
  const [playingSoundId, setPlayingSoundId] = useState<string | null>(null);
  const audioStopRef = useRef<{ stop: () => void } | null>(null);
  const previewTimeoutRef = useRef<any>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const rankScrollRef = useRef<HTMLDivElement | null>(null);

  // Sync from props
  useEffect(() => {
    if (userData) {
      if (userData.displayName) setDisplayName(formatPersonName(userData.displayName));
      if (userData.firstName !== undefined) setFirstName(formatPersonName(userData.firstName || ''));
      if (userData.lastName !== undefined) setLastName(formatPersonName(userData.lastName || ''));
      setDob(userData.dob || '');
      setHeight(userData.height || '');
      if (userData.heightUnit) setHeightUnit(userData.heightUnit);
      setWeight(userData.weight || '');
      if (userData.weightUnit) setWeightUnit(userData.weightUnit);
      setGender(userData.gender || '');
      if (userData.alarmSound) setSelectedAlarm(userData.alarmSound);
      setAvatarUrl(sanitizeAvatarUrl(userData.avatarUrl) || '');
      setCustomSoundName(userData.customRingtoneName ?? null);
    } else {
      setAvatarUrl('');
      setCustomSoundName(null);
    }
  }, [userData]);

  const loadAdminFeedback = React.useCallback(async () => {
    if (!isAdminAccount) return;
    setAdminFeedbackLoading(true);
    setAdminFeedbackNotice(null);
    const res = await fetchAllFeedbackForAdmin();
    setAdminFeedbackItems(res.items);
    if (res.source !== 'cloud' && res.errorMessage) {
      setAdminFeedbackNotice(res.errorMessage);
    }
    setAdminFeedbackLoading(false);
  }, [isAdminAccount]);

  useEffect(() => {
    if (isAdminAccount) {
      void loadAdminFeedback();
    }
  }, [isAdminAccount, loadAdminFeedback]);

  useEffect(() => {
    const onVersionChange = () => setInstalledVersion(getInstalledAppVersion());
    const onReleaseChange = () => setLatestPublishedRelease(readLocalPublishedRelease());
    window.addEventListener(APP_VERSION_EVENT, onVersionChange);
    window.addEventListener(APP_RELEASE_EVENT, onReleaseChange);
    return () => {
      window.removeEventListener(APP_VERSION_EVENT, onVersionChange);
      window.removeEventListener(APP_RELEASE_EVENT, onReleaseChange);
    };
  }, []);

  useEffect(() => {
    if (language) setSelectedLanguage(language);
  }, [language]);

  // Clean up audio on unmount
  useEffect(() => {
    return () => {
      if (previewTimeoutRef.current) {
        clearTimeout(previewTimeoutRef.current);
      }
      if (audioStopRef.current) {
        audioStopRef.current.stop();
      }
    };
  }, []);

  // Handle avatar photo upload (compressed for Firebase + local offline profile storage)
  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const base64 = event.target?.result as string;
      if (!base64) return;
      const compressed = await compressAvatarDataUrl(base64, 220000);
      const candidateUrl = compressed || (base64.length <= 340000 ? base64 : '');
      const finalUrl = sanitizeAvatarUrl(candidateUrl);
      if (!finalUrl) return;
      setAvatarUrl(finalUrl);
      if (onUpdateProfile) {
        onUpdateProfile({ avatarUrl: finalUrl });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Sound auditioning helper (auditions for full 20 seconds - more than 10s)
  const handlePlaySound = (soundId: string) => {
    if (previewTimeoutRef.current) {
      clearTimeout(previewTimeoutRef.current);
      previewTimeoutRef.current = null;
    }

    if (playingSoundId === soundId) {
      if (audioStopRef.current) {
        audioStopRef.current.stop();
        audioStopRef.current = null;
      }
      setPlayingSoundId(null);
    } else {
      if (audioStopRef.current) {
        audioStopRef.current.stop();
      }
      const controller = playAlarmSound(soundId, false, () => {
        setPlayingSoundId(null);
        audioStopRef.current = null;
      });
      audioStopRef.current = controller;
      setPlayingSoundId(soundId);
      // Auto stop preview after 20 seconds (more than 10s)
      previewTimeoutRef.current = setTimeout(() => {
        if (audioStopRef.current) {
          audioStopRef.current.stop();
          audioStopRef.current = null;
        }
        setPlayingSoundId(null);
      }, 20000);
    }
  };

  // Custom audio file upload handler
  const handleCustomAudioUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const dataUrl = event.target?.result as string;
      if (dataUrl) {
        await saveCustomRingtone(dataUrl, file.name);
        setCustomSoundName(file.name);
        setSelectedAlarm('custom');
        if (onUpdateProfile) {
          onUpdateProfile({
            alarmSound: 'custom',
            customRingtoneName: file.name,
            ...(dataUrl.length <= 680000 ? { customRingtoneData: dataUrl } : {}),
          });
        }
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Remove custom audio
  const handleRemoveCustomAudio = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (audioStopRef.current && playingSoundId === 'custom') {
      audioStopRef.current.stop();
      setPlayingSoundId(null);
    }
    await deleteCustomRingtone();
    setCustomSoundName(null);
    if (selectedAlarm === 'custom') {
      setSelectedAlarm('alarm_1');
      if (onUpdateProfile) {
        onUpdateProfile({
          alarmSound: 'alarm_1',
          customRingtoneName: null,
          customRingtoneData: null,
        });
      }
    } else if (onUpdateProfile) {
      onUpdateProfile({ customRingtoneName: null, customRingtoneData: null });
    }
  };

  // Save profile edits
  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editFirstName.trim()) {
      setEditError(translateTerm(selectedLanguage, 'First name is required'));
      return;
    }
    if (!editDob) {
      setEditError(translateTerm(selectedLanguage, 'Date of birth is required'));
      return;
    }
    if (!editGender) {
      setEditError(translateTerm(selectedLanguage, 'Please select your gender'));
      return;
    }
    const cleanFirst = formatPersonName(editFirstName);
    const cleanLast = formatPersonName(editLastName);
    const finalName = cleanLast
      ? `${cleanFirst} ${cleanLast}`
      : cleanFirst;
    setFirstName(cleanFirst);
    setLastName(cleanLast);
    setDisplayName(finalName);
    setDob(editDob);
    setHeight(editHeight);
    setHeightUnit(editHeightUnit);
    setWeight(editWeight);
    setWeightUnit(editWeightUnit);
    setGender(editGender);
    if (onUpdateProfile) {
      onUpdateProfile({
        firstName: cleanFirst,
        lastName: cleanLast,
        displayName: finalName,
        dob: editDob,
        height: editHeight.trim() || undefined,
        heightUnit: editHeightUnit,
        weight: editWeight.trim() || undefined,
        weightUnit: editWeightUnit,
        gender: editGender
      });
    }
    setEditError('');
    setShowEditModal(false);
  };

  // Helper functions for parameter changes in edit modal
  const getEditHeightPlaceholder = () => {
    if (editHeightUnit === 'cm') {
      if (editGender === 'female') return '162';
      if (editGender === 'male') return '175';
      return '170';
    } else {
      if (editGender === 'female') return '5.3';
      if (editGender === 'male') return '5.9';
      return '5.6';
    }
  };

  const getEditWeightPlaceholder = () => {
    if (editWeightUnit === 'kg') {
      if (editGender === 'female') return '55';
      if (editGender === 'male') return '70';
      return '65';
    } else {
      if (editGender === 'female') return '121';
      if (editGender === 'male') return '154';
      return '143';
    }
  };

  const handleToggleEditHeightUnit = (targetUnit: 'cm' | 'ft') => {
    if (targetUnit === editHeightUnit) return;
    if (editHeight && !isNaN(parseFloat(editHeight))) {
      const val = parseFloat(editHeight);
      if (targetUnit === 'ft') {
        setEditHeight((val / 30.48).toFixed(1));
      } else {
        setEditHeight(Math.round(val * 30.48).toString());
      }
    }
    setEditHeightUnit(targetUnit);
  };

  const handleToggleEditWeightUnit = (targetUnit: 'kg' | 'lbs') => {
    if (targetUnit === editWeightUnit) return;
    if (editWeight && !isNaN(parseFloat(editWeight))) {
      const val = parseFloat(editWeight);
      if (targetUnit === 'lbs') {
        setEditWeight(Math.round(val * 2.20462).toString());
      } else {
        setEditWeight(Math.round(val / 2.20462).toString());
      }
    }
    setEditWeightUnit(targetUnit);
  };

  // Find active language display name
  const activeLanguageObj = LANGUAGES.find(l => l.code === selectedLanguage);
  const activeLanguageName = activeLanguageObj ? activeLanguageObj.name.split(' ')[0] : 'English';

  // Find active theme
  const currentThemeId = theme || (isDark ? 'dark' : 'sky');
  const activeThemeObj = APP_THEMES.find(th => th.id === currentThemeId) || APP_THEMES[0];

  // Find active alarm display name
  const activeAlarmObj = ALARM_SOUNDS.find(s => s.id === selectedAlarm);
  const activeAlarmName = selectedAlarm === 'custom'
    ? (customSoundName || 'Custom Ringtone')
    : (activeAlarmObj ? activeAlarmObj.name : ALARM_SOUNDS[0]?.name || 'Sunrise Melody');

  // Active badge popup animation
  const currentBadgeAnimId = badgeAnimationStyle || localBadgeAnim;

  // Ranking calculation based on daily task completions and persisted stats
  const effectiveTasks = useMemo<Task[]>(() => tasks ?? [], [tasks]);

  const effectiveCompletions = useMemo<Completions>(() => completions ?? {}, [completions]);

  const activeBreakSettings: BreakSettings = breakSettings ?? {
    sundayBreakEnabled: false,
    breakDates: [],
  };
  const todayDateStr = format(new Date(), 'yyyy-MM-dd');
  const currentMonthKey = todayDateStr.slice(0, 7);
  const currentMonthBreakCount = activeBreakSettings.breakDates.filter(d => d.startsWith(currentMonthKey)).length;

  const ranking = useMemo(
    () =>
      calculateRankingState(
        effectiveTasks,
        effectiveCompletions,
        rankingStats ?? undefined,
        activeBreakSettings
      ),
    [effectiveTasks, effectiveCompletions, rankingStats, activeBreakSettings]
  );

  const displayTier = ranking.currentRank || RANK_TIERS[0];
  const isRankActive = Boolean(ranking.currentRank);

  const currentUid = authUser?.id || userData?.uid || '';
  const currentUsername = (authUser?.username || userData?.username || 'user').replace(/^@+/, '');

  const selfLeaderboardEntry = useMemo<LeaderboardEntry | null>(() => {
    if (!currentUid) return null;
    return {
      uid: currentUid,
      username: currentUsername,
      currentRank: ranking.currentRank?.id || '',
      rankPoints: ranking.rankPoints,
      currentStreak: ranking.currentStreak,
      longestStreak: ranking.longestStreak,
      unlockedBadgeCount: ranking.unlockedBadgeCount,
    };
  }, [
    currentUid,
    currentUsername,
    ranking.currentRank?.id,
    ranking.rankPoints,
    ranking.currentStreak,
    ranking.longestStreak,
    ranking.unlockedBadgeCount,
  ]);

  const loadWorldLeaderboard = async () => {
    setLeaderboardLoading(true);
    try {
      if (currentUid) {
        await syncPublicLeaderboardEntry(currentUid, {
          username: currentUsername,
          currentRank: ranking.currentRank?.id || '',
          rankPoints: ranking.rankPoints,
          currentStreak: ranking.currentStreak,
          longestStreak: ranking.longestStreak,
          unlockedBadgeCount: ranking.unlockedBadgeCount,
        });
      }
      const res = await fetchWorldLeaderboard(100);
      setLeaderboardSource(res.source);
      const merged = selfLeaderboardEntry
        ? [...res.entries.filter((e) => e.uid !== selfLeaderboardEntry.uid), selfLeaderboardEntry]
        : res.entries;
      setLeaderboardEntries(sortWorldLeaderboard(merged));
    } finally {
      setLeaderboardLoading(false);
    }
  };

  useEffect(() => {
    if (!showRankModal) return;
    void loadWorldLeaderboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showRankModal]);

  const sortedWorldLeaderboard = useMemo(() => {
    const merged = selfLeaderboardEntry
      ? [...leaderboardEntries.filter((e) => e.uid !== selfLeaderboardEntry.uid), selfLeaderboardEntry]
      : leaderboardEntries;
    return sortWorldLeaderboard(merged);
  }, [leaderboardEntries, selfLeaderboardEntry]);

  const topLeaderboardUser = sortedWorldLeaderboard[0] || null;
  const currentUserPosition = currentUid
    ? sortedWorldLeaderboard.findIndex((e) => e.uid === currentUid)
    : -1;

  return (
    <div className={`relative w-full max-w-md sm:max-w-xl mx-auto flex-1 flex flex-col min-h-0 px-3 sm:px-4 py-2 select-none overflow-y-auto custom-scrollbar ${
      isDark ? 'text-white' : 'text-slate-800'
    }`}>

      {/* Profile Avatar & Header Area */}
      <div className="flex flex-col items-center pt-3 sm:pt-5 pb-2 text-center">
        {/* Profile Picture with Camera Action Badge */}
        <div className="relative group">
          <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-full overflow-hidden border-2 border-blue-500/40 relative bg-slate-800 shadow-xl flex items-center justify-center">
            {sanitizeAvatarUrl(avatarUrl) ? (
              <img 
                src={sanitizeAvatarUrl(avatarUrl)} 
                alt={displayName} 
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-tr from-slate-900 via-slate-800 to-blue-950 flex items-center justify-center text-white text-3xl font-black select-none">
                {firstName && lastName
                  ? `${firstName[0]}${lastName[0]}`.toUpperCase()
                  : firstName ? firstName.slice(0, 2).toUpperCase() : <User className="w-12 h-12 text-slate-400" />}
              </div>
            )}
          </div>

          {/* Camera Button */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={`absolute bottom-0 right-1 w-8 h-8 rounded-full bg-[#2563EB] hover:bg-blue-600 active:scale-95 text-white flex items-center justify-center shadow-lg border-2 cursor-pointer transition-all ${
              isDark ? 'border-[#0B1120]' : 'border-white'
            }`}
            title={translateTerm(selectedLanguage, "Change photo")}
            aria-label={translateTerm(selectedLanguage, "Change photo")}
          >
            <Camera className="w-4 h-4 text-white" />
          </button>
          
          <input
            type="file"
            ref={fileInputRef}
            onChange={handlePhotoUpload}
            accept="image/*"
            className="hidden"
          />
        </div>

        {/* Name and Edit Trigger */}
        <div className="mt-3.5 flex items-center justify-center">
          <h2 className={`text-xl sm:text-2xl font-bold tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
            {formatPersonName(displayName)}
          </h2>
          <button
            type="button"
            onClick={() => {
              setEditFirstName(formatPersonName(firstName));
              setEditLastName(formatPersonName(lastName));
              setEditDob(dob);
              setEditHeight(height);
              setEditHeightUnit(heightUnit);
              setEditWeight(weight);
              setEditWeightUnit(weightUnit);
              setEditGender(gender);
              setEditError('');
              setShowEditModal(true);
            }}
            className="text-sm font-semibold text-blue-500 hover:text-blue-400 ml-2.5 cursor-pointer transition-colors"
          >
            {translateTerm(selectedLanguage, 'Edit')}
          </button>
        </div>

        {/* Authenticated Username & Email */}
        {authUser && (
          <p className={`text-xs font-medium tracking-wide mt-1 max-w-full px-3 break-all text-center ${isDark ? 'text-blue-300/85' : 'text-blue-600/90'}`}>
            @{authUser.username} · {authUser.email}
          </p>
        )}

      </div>



      {/* Rank & Streak Showcase Card */}
      <div
        data-tour="profile-ranks"
        className={`mt-3 rounded-2xl border p-4 transition-all ${
          isDark ? 'bg-[#131D33] border-blue-900/30 shadow-lg' : 'bg-slate-100 border-slate-200 shadow-sm'
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                setRankModalSection('user_rank');
                setSelectedBadgeTier(displayTier);
                setShowRankModal(true);
              }}
              className={`relative w-16 h-16 sm:w-20 sm:h-20 rounded-2xl flex items-center justify-center shrink-0 border p-0 transition-transform hover:scale-105 cursor-pointer ${
                isDark ? 'bg-[#0B1120] border-blue-500/30' : 'bg-white border-slate-200'
              }`}
              style={isRankActive ? { boxShadow: `0 0 22px ${displayTier.glowRgba}` } : undefined}
              title={translateTerm(selectedLanguage, 'View All Ranks')}
            >
              <AnimatedBadge
                tier={displayTier}
                variant="card"
                active={isRankActive}
                grayscale={!isRankActive}
              />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className={`text-[10px] font-bold uppercase tracking-wider ${
                  isDark ? 'text-blue-400' : 'text-blue-600'
                }`}>
                  {translateTerm(selectedLanguage, 'Current Rank')}
                </span>
              </div>
              <div className="flex items-center gap-1.5 mt-0.5">
                <h3 className={`text-lg sm:text-xl font-extrabold tracking-tight truncate ${
                  isDark ? 'text-white' : 'text-slate-900'
                }`}>
                  {ranking.currentRank
                    ? translateTerm(selectedLanguage, ranking.currentRank.name)
                    : translateTerm(selectedLanguage, 'No Rank')}
                </h3>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setRankModalSection('ranks');
              setSelectedBadgeTier(displayTier);
              setShowRankModal(true);
            }}
            className={`px-3 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
              isDark
                ? 'bg-blue-500/15 border-blue-500/30 text-blue-300 hover:bg-blue-500/25'
                : 'bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100'
            }`}
          >
            <Award className={`w-3.5 h-3.5 ${isDark ? 'text-blue-400' : 'text-blue-600'}`} />
            <span>{ranking.unlockedBadgeCount}/10</span>
          </button>
        </div>

        {/* Streak Metrics Grid */}
        <div className={`grid ${ranking.eliteAchieved ? 'grid-cols-3' : 'grid-cols-2'} gap-2 mt-3.5`}>
          <div className={`rounded-xl px-3 py-2 border ${
            isDark ? 'bg-[#0B1120] border-blue-900/30' : 'bg-white border-slate-200'
          }`}>
            <div className={`text-[10px] font-bold uppercase tracking-wider ${
              isDark ? 'text-slate-400' : 'text-slate-500'
            }`}>
              {translateTerm(selectedLanguage, 'Current Streak')}
            </div>
            <div className={`text-sm sm:text-base font-extrabold mt-0.5 ${
              isDark ? 'text-white' : 'text-slate-900'
            }`}>
              🔥 {ranking.currentStreak} {ranking.currentStreak === 1 ? 'Day' : 'Days'}
            </div>
          </div>

          <div className={`rounded-xl px-3 py-2 border ${
            isDark ? 'bg-[#0B1120] border-blue-900/30' : 'bg-white border-slate-200'
          }`}>
            <div className={`text-[10px] font-bold uppercase tracking-wider ${
              isDark ? 'text-slate-400' : 'text-slate-500'
            }`}>
              {translateTerm(selectedLanguage, 'Longest Streak')}
            </div>
            <div className={`text-sm sm:text-base font-extrabold mt-0.5 ${
              isDark ? 'text-white' : 'text-slate-900'
            }`}>
              🔥 {ranking.longestStreak} {ranking.longestStreak === 1 ? 'Day' : 'Days'}
            </div>
          </div>

          {ranking.eliteAchieved && (
            <div className={`rounded-xl px-3 py-2 border ${
              isDark ? 'bg-[#0B1120] border-blue-900/30' : 'bg-white border-slate-200'
            }`}>
              <div className={`text-[10px] font-bold uppercase tracking-wider ${
                isDark ? 'text-slate-400' : 'text-slate-500'
              }`}>
                Elite Achieved
              </div>
              <div className="text-sm sm:text-base font-extrabold mt-0.5 text-emerald-400">
                ✅ 728 Pts
              </div>
            </div>
          )}
        </div>

        {/* Progress to Next Rank */}
        <div className={`mt-3 rounded-xl px-3 py-2.5 border ${
          isDark ? 'bg-[#0B1120] border-blue-900/30' : 'bg-white border-slate-200'
        }`}>
          <div className="flex items-center justify-between text-xs font-bold mb-1.5">
            <span className={isDark ? 'text-slate-200' : 'text-slate-800'}>
              {ranking.isElite || !ranking.nextRank
                ? 'Elite Rank Achieved'
                : `Progress to ${ranking.nextRank.name}`}
            </span>
            <span className={isDark ? 'text-blue-400' : 'text-blue-600'}>
              {ranking.isElite || !ranking.nextRank
                ? '✅ 728+ Pts'
                : `${ranking.rankPoints} / ${ranking.targetDays} Pts (${ranking.progressPercent}%)`}
            </span>
          </div>
          <div className={`w-full h-2.5 rounded-full overflow-hidden ${
            isDark ? 'bg-[#18233C]' : 'bg-slate-200'
          }`}>
            <div
              className="h-full rounded-full bg-gradient-to-r from-blue-700 to-blue-500 transition-all duration-500"
              style={{ width: `${ranking.progressPercent}%` }}
            />
          </div>
          <p className={`mt-1.5 text-[11px] font-medium leading-relaxed ${
            isDark ? 'text-slate-400/90' : 'text-slate-500'
          }`}>
            Earn +1 pt for starred tasks and +1 pt for standard tasks daily (2 pts/day max).
          </p>
        </div>

        {/* Permanent Badges Strip */}
        <div className="mt-3">
          <div className="flex items-center justify-between mb-1.5">
            <span className={`text-[10px] font-bold uppercase tracking-wider ${
              isDark ? 'text-slate-400' : 'text-slate-500'
            }`}>
              🎖️ Rank Vault
            </span>
            <button
              type="button"
              onClick={() => {
                setRankModalSection('user_rank');
                setSelectedBadgeTier(displayTier);
                setShowRankModal(true);
              }}
              className={`text-[11px] font-semibold cursor-pointer transition-colors ${
                isDark ? 'text-blue-400 hover:text-blue-300' : 'text-blue-600 hover:text-blue-700'
              }`}
            >
              View Ranks →
            </button>
          </div>
          <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
            {RANK_TIERS.map((tier) => {
              const unlockedDate = ranking.unlockedBadges[tier.id];
              const unlocked = Boolean(unlockedDate);
              return (
                <button
                  key={tier.id}
                  type="button"
                  onClick={() => {
                    if (unlocked && onPreviewBadgeAnimation) {
                      onPreviewBadgeAnimation(currentBadgeAnimId, tier, unlockedDate);
                    } else {
                      setRankModalSection('ranks');
                      setSelectedBadgeTier(tier);
                      setShowRankModal(true);
                    }
                  }}
                  title={`${tier.emoji} ${tier.name} Rank — ${unlocked ? `Unlocked (${unlockedDate}) • Click to reveal` : `Unlocks at Day ${tier.badgeUnlockDay}`}`}
                  className={`relative aspect-square rounded-xl p-0.5 border flex items-center justify-center overflow-hidden transition-all cursor-pointer ${
                    unlocked
                      ? isDark
                        ? 'bg-[#0B1120] border-blue-500/40 hover:border-blue-400'
                        : 'bg-white border-blue-300 hover:border-blue-400'
                      : isDark
                      ? 'bg-[#0B1120]/60 border-slate-800 hover:border-slate-700'
                      : 'bg-white/70 border-slate-200 hover:border-slate-300'
                  }`}
                  style={unlocked ? { boxShadow: `0 0 14px ${tier.glowRgba}` } : undefined}
                >
                  <AnimatedBadge
                    tier={tier}
                    variant="strip"
                    active={unlocked}
                    grayscale={!unlocked}
                  />
                  {!unlocked && (
                    <Lock className={`w-2.5 h-2.5 absolute bottom-0.5 right-0.5 ${
                      isDark ? 'text-slate-400' : 'text-slate-500'
                    }`} />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Settings Options List */}
      <div className="mt-4 space-y-2.5">
        <div data-tour="profile-settings" className="space-y-2.5">
        <button
          type="button"
          onClick={() => setShowThemeModal(true)}
          className={`w-full p-3.5 rounded-2xl flex items-center justify-between transition-all cursor-pointer ${
            isDark ? 'bg-[#131D33] hover:bg-[#1A2846] border border-blue-900/30' : 'bg-slate-100 hover:bg-slate-200 border border-slate-200'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className={`relative w-9 h-9 rounded-xl flex items-center justify-center border overflow-hidden ${
              isDark
                ? 'bg-gradient-to-br from-purple-500/25 via-fuchsia-500/20 to-pink-500/25 border-purple-400/35 shadow-[0_4px_12px_rgba(168,85,247,0.24),inset_0_1px_0_rgba(255,255,255,0.25)]'
                : 'bg-gradient-to-br from-purple-50 via-fuchsia-50 to-pink-100 border-purple-300/80 shadow-[0_3px_10px_rgba(168,85,247,0.18),inset_0_1px_0_rgba(255,255,255,0.9)]'
            }`}>
              <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 to-transparent" />
              <svg className="relative w-5 h-5 drop-shadow-[0_1px_2px_rgba(147,51,234,0.35)]" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <defs>
                  <linearGradient id="stdPaletteGrad" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#8B5CF6" />
                    <stop offset="55%" stopColor="#A855F7" />
                    <stop offset="100%" stopColor="#EC4899" />
                  </linearGradient>
                </defs>
                <path
                  d="M12 3a9 9 0 0 0 0 18 1.7 1.7 0 0 0 1.7-1.7c0-.45-.17-.87-.45-1.18a1.7 1.7 0 0 1 1.25-2.85H16a5 5 0 0 0 5-5c0-4.08-4.03-7.27-9-7.27Z"
                  fill="url(#stdPaletteGrad)"
                  stroke="#DDD6FE"
                  strokeOpacity="0.65"
                  strokeWidth="0.9"
                  strokeLinejoin="round"
                />
                <circle cx="8" cy="10.4" r="1.45" fill="#FDE047" />
                <circle cx="11.8" cy="7.2" r="1.45" fill="#FFFFFF" />
                <circle cx="15.8" cy="9.4" r="1.45" fill="#34D399" />
                <circle cx="8.1" cy="14.6" r="1.45" fill="#38BDF8" />
              </svg>
            </div>
            <span className="text-sm font-semibold">{translateTerm(selectedLanguage, 'Theme')}</span>
          </div>
          <div className={`flex items-center gap-1.5 text-xs font-medium ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
            <span
              className="w-3 h-3 rounded-full border border-white/25 shrink-0"
              style={{ backgroundColor: activeThemeObj.accent }}
            />
            <span>{translateTerm(selectedLanguage, activeThemeObj.name)}</span>
            <ChevronRight className="w-4 h-4" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setShowLanguageModal(true)}
          className={`w-full p-3.5 rounded-2xl flex items-center justify-between transition-all cursor-pointer ${
            isDark ? 'bg-[#131D33] hover:bg-[#1A2846] border border-blue-900/30' : 'bg-slate-100 hover:bg-slate-200 border border-slate-200'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className={`relative w-9 h-9 rounded-xl flex items-center justify-center border overflow-hidden ${
              isDark
                ? 'bg-gradient-to-br from-sky-500/25 via-blue-500/20 to-emerald-500/25 border-sky-400/35 shadow-[0_4px_12px_rgba(14,165,233,0.24),inset_0_1px_0_rgba(255,255,255,0.25)]'
                : 'bg-gradient-to-br from-sky-50 via-blue-50 to-emerald-100 border-sky-300/80 shadow-[0_3px_10px_rgba(14,165,233,0.18),inset_0_1px_0_rgba(255,255,255,0.9)]'
            }`}>
              <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 to-transparent" />
              <svg className="relative w-5 h-5 drop-shadow-[0_1px_2px_rgba(14,165,233,0.3)]" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <defs>
                  <linearGradient id="stdGlobeStroke" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#0284C7" />
                    <stop offset="50%" stopColor="#0EA5E9" />
                    <stop offset="100%" stopColor="#10B981" />
                  </linearGradient>
                </defs>
                <circle
                  cx="12"
                  cy="12"
                  r="8.8"
                  fill="#0EA5E9"
                  fillOpacity={isDark ? 0.18 : 0.14}
                  stroke="url(#stdGlobeStroke)"
                  strokeWidth="1.9"
                />
                <path d="M3.4 12h17.2" stroke="url(#stdGlobeStroke)" strokeWidth="1.75" strokeLinecap="round" />
                <ellipse cx="12" cy="12" rx="3.9" ry="8.8" stroke="url(#stdGlobeStroke)" strokeWidth="1.75" />
              </svg>
            </div>
            <span className="text-sm font-semibold">{translateTerm(selectedLanguage, 'Language')}</span>
          </div>
          <div className={`flex items-center gap-1 text-xs font-medium ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
            <span>{activeLanguageName}</span>
            <ChevronRight className="w-4 h-4" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setShowAlarmModal(true)}
          className={`w-full p-3.5 rounded-2xl flex items-center justify-between transition-all cursor-pointer ${
            isDark ? 'bg-[#131D33] hover:bg-[#1A2846] border border-blue-900/30' : 'bg-slate-100 hover:bg-slate-200 border border-slate-200'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className={`relative w-9 h-9 rounded-xl flex items-center justify-center border overflow-hidden ${
              isDark
                ? 'bg-gradient-to-br from-amber-500/25 via-orange-500/20 to-yellow-500/25 border-amber-400/35 shadow-[0_4px_12px_rgba(245,158,11,0.24),inset_0_1px_0_rgba(255,255,255,0.25)]'
                : 'bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-100 border-amber-300/80 shadow-[0_3px_10px_rgba(245,158,11,0.2),inset_0_1px_0_rgba(255,255,255,0.9)]'
            }`}>
              <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 to-transparent" />
              <svg className="relative w-5 h-5 drop-shadow-[0_1px_2px_rgba(217,119,6,0.35)]" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <defs>
                  <linearGradient id="stdBellGold" x1="6" y1="4" x2="18" y2="18" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#FBBF24" />
                    <stop offset="55%" stopColor="#F59E0B" />
                    <stop offset="100%" stopColor="#EA580C" />
                  </linearGradient>
                </defs>
                <path d="M5 7.6a6 6 0 0 0-1.2 3.7M19 7.6a6 6 0 0 1 1.2 3.7" stroke="#F59E0B" strokeWidth="1.6" strokeLinecap="round" />
                <circle cx="12" cy="4.4" r="1.2" fill="#F59E0B" />
                <path d="M10.1 18.2a2 2 0 0 0 3.8 0" fill="#EA580C" />
                <path
                  d="M17.6 15.8c-.9-.9-1.4-2.1-1.4-3.4v-1.9a4.2 4.2 0 1 0-8.4 0v1.9c0 1.3-.5 2.5-1.4 3.4-.4.4-.1 1.1.5 1.1h10.2c.6 0 .9-.7.5-1.1Z"
                  fill="url(#stdBellGold)"
                  stroke="#FDE68A"
                  strokeOpacity="0.65"
                  strokeWidth="0.9"
                  strokeLinejoin="round"
                />
                <path d="M9.8 8.8c0-1.1.7-2 1.7-2.4" stroke="#FFFFFF" strokeOpacity="0.7" strokeWidth="1.3" strokeLinecap="round" />
              </svg>
            </div>
            <span className="text-sm font-semibold">{translateTerm(selectedLanguage, 'Alarm Sound')}</span>
          </div>
          <div className={`flex items-center gap-1 text-xs font-medium ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
            <span className="max-w-[120px] truncate">{activeAlarmName}</span>
            <ChevronRight className="w-4 h-4" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setBreakLimitNotice(false);
            setBreakCalendarMonth(new Date());
            setShowBreakModal(true);
          }}
          className={`w-full p-3.5 rounded-2xl flex items-center justify-between transition-all cursor-pointer ${
            isDark ? 'bg-[#131D33] hover:bg-[#1A2846] border border-blue-900/30' : 'bg-slate-100 hover:bg-slate-200 border border-slate-200'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className={`relative w-9 h-9 rounded-xl flex items-center justify-center border overflow-hidden ${
              isDark
                ? 'bg-gradient-to-br from-rose-500/25 via-pink-500/20 to-orange-500/20 border-rose-400/35 shadow-[0_4px_12px_rgba(244,63,94,0.24),inset_0_1px_0_rgba(255,255,255,0.25)]'
                : 'bg-gradient-to-br from-rose-50 via-pink-50 to-orange-50 border-rose-300/80 shadow-[0_3px_10px_rgba(244,63,94,0.18),inset_0_1px_0_rgba(255,255,255,0.9)]'
            }`}>
              <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 to-transparent" />
              <svg className="relative w-5 h-5 drop-shadow-[0_1px_2px_rgba(225,29,72,0.35)]" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <defs>
                  <linearGradient id="premCalTop" x1="4" y1="5" x2="20" y2="10" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#FB7185" />
                    <stop offset="100%" stopColor="#E11D48" />
                  </linearGradient>
                  <linearGradient id="premCalSheet" x1="4" y1="9" x2="20" y2="20" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#FFFFFF" />
                    <stop offset="100%" stopColor="#FFE4E6" />
                  </linearGradient>
                </defs>
                <rect x="4" y="5.5" width="16" height="14.5" rx="3.2" fill="url(#premCalSheet)" stroke="#FDA4AF" strokeOpacity="0.65" strokeWidth="0.9" />
                <path d="M4 8.7A3.2 3.2 0 0 1 7.2 5.5h9.6A3.2 3.2 0 0 1 20 8.7V10H4V8.7Z" fill="url(#premCalTop)" />
                <rect x="7.8" y="3.5" width="2" height="3.5" rx="1" fill="#FECDD3" />
                <rect x="14.2" y="3.5" width="2" height="3.5" rx="1" fill="#FECDD3" />
                <path d="M9.7 13l4.6 4.4M14.3 13l-4.6 4.4" stroke="#E11D48" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </div>
            <span className="text-sm font-semibold">Break &amp; Sunday</span>
          </div>
          <div className={`flex items-center gap-1.5 text-xs font-medium ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
            <span>
              {activeBreakSettings.sundayBreakEnabled ? 'Sun X' : 'Sun Off'} • {currentMonthBreakCount}/{MAX_MONTHLY_BREAK_DAYS}
            </span>
            <ChevronRight className="w-4 h-4" />
          </div>
        </button>
        </div>

        {onReplayGuide && (
          <button
            type="button"
            onClick={onReplayGuide}
            className={`w-full p-3.5 rounded-2xl flex items-center justify-between transition-all cursor-pointer ${
              isDark ? 'bg-[#131D33] hover:bg-[#1A2846] border border-blue-900/30' : 'bg-slate-100 hover:bg-slate-200 border border-slate-200'
            }`}
          >
            <div className="flex items-center gap-3">
              <div className={`relative w-9 h-9 rounded-xl flex items-center justify-center border overflow-hidden ${
                isDark
                  ? 'bg-gradient-to-br from-emerald-500/25 via-teal-500/20 to-cyan-500/25 border-emerald-400/35 shadow-[0_4px_12px_rgba(16,185,129,0.24),inset_0_1px_0_rgba(255,255,255,0.25)]'
                  : 'bg-gradient-to-br from-emerald-50 via-teal-50 to-cyan-100 border-emerald-300/80 shadow-[0_3px_10px_rgba(16,185,129,0.18),inset_0_1px_0_rgba(255,255,255,0.9)]'
              }`}>
                <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 to-transparent" />
                <svg className="relative w-5 h-5 drop-shadow-[0_1px_2px_rgba(16,185,129,0.35)]" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <defs>
                    <linearGradient id="appGuideGrad" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stopColor="#34D399" />
                      <stop offset="50%" stopColor="#10B981" />
                      <stop offset="100%" stopColor="#06B6D4" />
                    </linearGradient>
                  </defs>
                  <circle cx="12" cy="12" r="8.8" fill="url(#appGuideGrad)" stroke="#A7F3D0" strokeOpacity="0.6" strokeWidth="0.9" />
                  <path d="M9.6 9.4a2.5 2.5 0 0 1 4.8.9c0 1.6-2.4 2.1-2.4 3.4" stroke="#FFFFFF" strokeWidth="1.9" strokeLinecap="round" />
                  <circle cx="12" cy="16.5" r="1.15" fill="#FDE047" />
                </svg>
              </div>
              <span className="text-sm font-semibold">{translateTerm(selectedLanguage, 'App Guide')}</span>
            </div>
            <div className={`flex items-center gap-1 text-xs font-medium ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              <span>{translateTerm(selectedLanguage, 'How to Use')}</span>
              <ChevronRight className="w-4 h-4" />
            </div>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            setAboutTab('about');
            setFeedbackSubmitted(null);
            setFeedbackError(null);
            setShowAboutModal(true);
          }}
          className={`w-full p-3.5 rounded-2xl flex items-center justify-between transition-all cursor-pointer ${
            isDark ? 'bg-[#131D33] hover:bg-[#1A2846] border border-blue-900/30' : 'bg-slate-100 hover:bg-slate-200 border border-slate-200'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className={`relative w-9 h-9 rounded-xl flex items-center justify-center border overflow-hidden ${
              isDark
                ? 'bg-gradient-to-br from-cyan-500/25 via-blue-500/20 to-indigo-500/25 border-blue-400/35 shadow-[0_4px_12px_rgba(59,130,246,0.25),inset_0_1px_0_rgba(255,255,255,0.25)]'
                : 'bg-gradient-to-br from-cyan-50 via-blue-50 to-indigo-100 border-blue-300/80 shadow-[0_3px_10px_rgba(59,130,246,0.2),inset_0_1px_0_rgba(255,255,255,0.9)]'
            }`}>
              <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 to-transparent" />
              <svg className="relative w-5 h-5 drop-shadow-[0_1px_2px_rgba(37,99,235,0.4)]" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <defs>
                  <linearGradient id="aboutInfoGrad" x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#22D3EE" />
                    <stop offset="50%" stopColor="#3B82F6" />
                    <stop offset="100%" stopColor="#6366F1" />
                  </linearGradient>
                </defs>
                <circle cx="12" cy="12" r="8.8" fill="url(#aboutInfoGrad)" stroke="#BAE6FD" strokeOpacity="0.6" strokeWidth="0.9" />
                <path d="M7.2 6.8a6.8 6.8 0 0 1 5.2-2.1" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="1.2" strokeLinecap="round" />
                <circle cx="12" cy="8.1" r="1.25" fill="#FDE047" />
                <path d="M12 11.4v4.9" stroke="#FFFFFF" strokeWidth="2.1" strokeLinecap="round" />
              </svg>
            </div>
            <span className="text-sm font-semibold">{translateTerm(selectedLanguage, 'About TaskMaster')}</span>
          </div>
          <div className={`flex items-center gap-1.5 text-xs font-medium ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
            <span>v{installedVersion} · {translateTerm(selectedLanguage, 'Feedback')}</span>
            <ChevronRight className="w-4 h-4" />
          </div>
        </button>

        {onOpenPermissions && (
          <ProfilePermissionsButton
            isDark={isDark}
            uid={authUser?.id}
            onOpen={() => onOpenPermissions('overview')}
          />
        )}

        {!isInstalled && (isInstallable || isIOS) && (
          <button
            type="button"
            onClick={() => {
              if (isInstallable) {
                void install();
              } else if (isIOS) {
                setShowIOSInstallGuide(true);
              }
            }}
            className={`w-full p-3.5 rounded-2xl flex items-center justify-between transition-all cursor-pointer ${
              isDark
                ? 'bg-[#131D33] hover:bg-[#1A2846] border border-blue-900/30'
                : 'bg-slate-100 hover:bg-slate-200 border border-slate-200'
            }`}
          >
            <div className="flex items-center gap-3">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center border ${
                  isDark
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-600'
                }`}
              >
                <Download className="w-4 h-4" />
              </div>
              <span className="text-sm font-semibold">Install App (Offline Ready)</span>
            </div>
            <ChevronRight className={`w-4 h-4 ${isDark ? 'text-slate-400' : 'text-slate-600'}`} />
          </button>
        )}

        {isAdminAccount && onOpenAdminConsole && (
          <button
            type="button"
            onClick={onOpenAdminConsole}
            className={`w-full p-3.5 rounded-2xl flex items-center justify-between transition-all cursor-pointer ${
              isDark
                ? 'bg-[#131D33] hover:bg-blue-950/50 border border-blue-500/30 text-blue-300'
                : 'bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700'
            }`}
          >
            <div className="flex items-center gap-3">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center border ${
                  isDark
                    ? 'bg-blue-500/15 border-blue-500/30 text-blue-400'
                    : 'bg-blue-100 border-blue-200 text-blue-600'
                }`}
              >
                <Shield className="w-4 h-4" />
              </div>
              <span className="text-sm font-semibold">Admin Console</span>
            </div>
            <ChevronRight className="w-4 h-4 opacity-70" />
          </button>
        )}

        {isAdminAccount && (
          <button
            type="button"
            onClick={() => setShowNewUpdateModal(true)}
            className={`w-full p-3.5 rounded-2xl flex items-center justify-between transition-all cursor-pointer ${
              isDark
                ? 'bg-[#131D33] hover:bg-blue-950/50 border border-blue-500/30 text-blue-300'
                : 'bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700'
            }`}
          >
            <div className="flex items-center gap-3">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center border ${
                  isDark
                    ? 'bg-blue-500/15 border-blue-500/30 text-blue-400'
                    : 'bg-blue-100 border-blue-200 text-blue-600'
                }`}
              >
                <ArrowUpCircle className="w-4 h-4" />
              </div>
              <span className="text-sm font-semibold">New Update</span>
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                  latestPublishedRelease
                    ? 'bg-blue-600 text-white'
                    : isDark
                    ? 'bg-blue-500/20 text-blue-300'
                    : 'bg-blue-100 text-blue-700'
                }`}
              >
                v{latestPublishedRelease?.version || installedVersion}
              </span>
              <ChevronRight className="w-4 h-4 opacity-70" />
            </div>
          </button>
        )}

        {isAdminAccount && (
          <button
            type="button"
            onClick={() => {
              setShowReviewFeedbackModal(true);
              void loadAdminFeedback();
            }}
            className={`w-full p-3.5 rounded-2xl flex items-center justify-between transition-all cursor-pointer ${
              isDark
                ? 'bg-[#131D33] hover:bg-blue-950/50 border border-blue-500/30 text-blue-300'
                : 'bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700'
            }`}
          >
            <div className="flex items-center gap-3">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center border ${
                  isDark
                    ? 'bg-blue-500/15 border-blue-500/30 text-blue-400'
                    : 'bg-blue-100 border-blue-200 text-blue-600'
                }`}
              >
                <MessageSquare className="w-4 h-4" />
              </div>
              <span className="text-sm font-semibold">Review Feedback</span>
            </div>
            <div className="flex items-center gap-2">
              {adminFeedbackItems.filter((f) => f.status === 'new').length > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-600 text-white">
                  {adminFeedbackItems.filter((f) => f.status === 'new').length} New
                </span>
              )}
              <ChevronRight className="w-4 h-4 opacity-70" />
            </div>
          </button>
        )}

        {onLogout && (
          <button
            type="button"
            onClick={onLogout}
            className={`w-full p-3.5 rounded-2xl flex items-center justify-between transition-all cursor-pointer ${
              isDark
                ? 'bg-[#131D33] hover:bg-rose-950/40 border border-rose-500/25 text-rose-300'
                : 'bg-rose-50/70 hover:bg-rose-100 border border-rose-200 text-rose-700'
            }`}
          >
            <div className="flex items-center gap-3">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center border ${
                  isDark
                    ? 'bg-rose-500/15 border-rose-500/30 text-rose-400'
                    : 'bg-rose-100 border-rose-200 text-rose-600'
                }`}
              >
                <LogOut className="w-4 h-4" />
              </div>
              <span className="text-sm font-semibold">Log Out</span>
            </div>
            <ChevronRight className="w-4 h-4 opacity-70" />
          </button>
        )}
      </div>

      {/* Developed by RK Footer */}
      <div className="text-center text-xs text-slate-500 mt-auto pt-8 pb-3 tracking-wide">
        {translateTerm(selectedLanguage, 'Developed by RK')}
      </div>

      {/* Modal 1: Edit Profile (Full details) */}
      {showEditModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/35 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto">
          <div className="absolute inset-0" onClick={() => setShowEditModal(false)} />
          <div className={`relative w-full max-w-md rounded-2xl border p-4 sm:p-6 shadow-2xl z-10 animate-in zoom-in-95 duration-200 max-h-[90dvh] overflow-y-auto custom-scrollbar my-auto ${
            isDark ? 'bg-[#131D33] border-[#1E2B48] text-white' : 'bg-white border-slate-200 text-slate-900'
          }`}>
            <div className={`flex items-center justify-between mb-4 pb-2 border-b ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
              <h3 className={`text-lg font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                {translateTerm(selectedLanguage, 'Edit Profile')}
              </h3>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className={`p-1 rounded-lg transition-colors cursor-pointer ${isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'}`}
              >
                <X className="w-5 h-5 stroke-[2]" />
              </button>
            </div>

            {editError && (
              <div className="bg-red-500/10 border border-red-500/30 text-red-400 p-2.5 rounded-xl text-xs mb-3 text-center">
                {editError}
              </div>
            )}

            <form onSubmit={handleSaveEdit} className="space-y-4">
              {/* Username (Read-only) */}
              <div>
                <label className={`text-[11px] font-bold uppercase tracking-wider block mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {translateTerm(selectedLanguage, 'Username') || 'Username'}
                </label>
                <div className="relative">
                  <input
                    type="text"
                    readOnly
                    disabled
                    aria-readonly="true"
                    value={authUser?.username || userData?.username || ''}
                    className={`w-full border rounded-xl px-3.5 pr-9 py-2.5 text-sm outline-none cursor-not-allowed select-text ${
                      isDark
                        ? 'bg-[#0B1120]/60 border-slate-800 text-slate-300'
                        : 'bg-slate-100 border-slate-200 text-slate-600'
                    }`}
                  />
                  <Lock className={`w-3.5 h-3.5 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none ${isDark ? 'text-slate-500' : 'text-slate-400'}`} />
                </div>
              </div>

              {/* First & Last Name */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={`text-[11px] font-bold uppercase tracking-wider block mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {translateTerm(selectedLanguage, 'First Name')} <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    autoCapitalize="words"
                    value={editFirstName}
                    onChange={(e) => {
                      const el = e.currentTarget;
                      const pos = el.selectionStart;
                      setEditFirstName(capitalizeNameInput(el.value));
                      if (pos !== null) {
                        requestAnimationFrame(() => {
                          if (document.activeElement === el) el.setSelectionRange(pos, pos);
                        });
                      }
                    }}
                    placeholder={translateTerm(selectedLanguage, 'Enter first name') || 'First Name'}
                    className={`w-full border focus:border-blue-500 rounded-xl px-3.5 py-2.5 text-sm outline-none transition-colors ${
                      isDark ? 'bg-[#0B1120] border-slate-700/80 text-white placeholder-slate-500' : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                    }`}
                  />
                </div>

                <div>
                  <label className={`text-[11px] font-bold uppercase tracking-wider block mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {translateTerm(selectedLanguage, 'Last Name (Optional)')}
                  </label>
                  <input
                    type="text"
                    autoCapitalize="words"
                    value={editLastName}
                    onChange={(e) => {
                      const el = e.currentTarget;
                      const pos = el.selectionStart;
                      setEditLastName(capitalizeNameInput(el.value));
                      if (pos !== null) {
                        requestAnimationFrame(() => {
                          if (document.activeElement === el) el.setSelectionRange(pos, pos);
                        });
                      }
                    }}
                    placeholder={translateTerm(selectedLanguage, 'Enter last name (optional)') || 'Last Name'}
                    className={`w-full border focus:border-blue-500 rounded-xl px-3.5 py-2.5 text-sm outline-none transition-colors ${
                      isDark ? 'bg-[#0B1120] border-slate-700/80 text-white placeholder-slate-500' : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                    }`}
                  />
                </div>
              </div>

              {/* Date of Birth */}
              <div>
                <label className={`text-[11px] font-bold uppercase tracking-wider block mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {translateTerm(selectedLanguage, 'Date of Birth')} <span className="text-red-400">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={editDob}
                  onChange={(e) => setEditDob(e.target.value)}
                  className={`w-full border focus:border-blue-500 rounded-xl px-3.5 py-2.5 text-sm outline-none font-mono transition-colors ${
                    isDark ? 'bg-[#0B1120] border-slate-700/80 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              {/* Gender (Required) */}
              <div>
                <label className={`text-[11px] font-bold uppercase tracking-wider block mb-1.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {translateTerm(selectedLanguage, 'Gender')} <span className="text-red-400">*</span>
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { id: 'male', label: 'Male' },
                    { id: 'female', label: 'Female' },
                    { id: 'other', label: 'Other' },
                    { id: 'prefer_not', label: 'Prefer not to say' }
                  ].map((opt) => {
                    const isSelected = editGender === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setEditGender(opt.id)}
                        className={`py-2 px-2 rounded-xl text-xs font-medium border text-center transition-all cursor-pointer ${
                          isSelected
                            ? isDark
                              ? 'bg-blue-600/30 border-blue-400 text-blue-300 font-semibold ring-1 ring-blue-500/50 shadow-sm'
                              : 'bg-blue-50 border-blue-500 text-blue-700 font-semibold ring-1 ring-blue-500/30 shadow-sm'
                            : isDark
                            ? 'bg-[#0B1120] border-slate-700/80 text-slate-400 hover:text-white hover:border-slate-600'
                            : 'bg-slate-50 border-slate-300 text-slate-600 hover:text-slate-900 hover:border-slate-400'
                        }`}
                      >
                        {translateTerm(selectedLanguage, opt.label)}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Height & Weight with Parameter Unit Toggles INSIDE the box */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={`text-[11px] font-bold uppercase tracking-wider block mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {translateTerm(selectedLanguage, 'Height (Optional)')}
                  </label>
                  <div className="relative flex items-center">
                    <input
                      type="number"
                      min={editHeightUnit === 'cm' ? '50' : '2.0'}
                      max={editHeightUnit === 'cm' ? '260' : '8.5'}
                      step={editHeightUnit === 'cm' ? '1' : '0.1'}
                      value={editHeight}
                      onChange={(e) => setEditHeight(e.target.value)}
                      placeholder={getEditHeightPlaceholder()}
                      className={`w-full border focus:border-blue-500 rounded-xl pl-3.5 pr-20 py-2.5 text-sm outline-none transition-colors font-mono ${
                        isDark ? 'bg-[#0B1120] border-slate-700/80 text-white placeholder-slate-500' : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                      }`}
                    />
                    <div className="absolute right-1.5 flex items-center">
                      <div className={`inline-flex rounded-lg p-0.5 border text-[10px] ${
                        isDark ? 'bg-[#131D33] border-slate-700/80' : 'bg-slate-200 border-slate-300'
                      }`}>
                        <button
                          type="button"
                          onClick={() => handleToggleEditHeightUnit('cm')}
                          className={`px-1.5 py-0.5 rounded-md transition-all font-bold cursor-pointer ${
                            editHeightUnit === 'cm'
                              ? 'bg-blue-600 text-white shadow-sm'
                              : isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          cm
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleEditHeightUnit('ft')}
                          className={`px-1.5 py-0.5 rounded-md transition-all font-bold cursor-pointer ${
                            editHeightUnit === 'ft'
                              ? 'bg-blue-600 text-white shadow-sm'
                              : isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          ft
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                <div>
                  <label className={`text-[11px] font-bold uppercase tracking-wider block mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {translateTerm(selectedLanguage, 'Weight (Optional)')}
                  </label>
                  <div className="relative flex items-center">
                    <input
                      type="number"
                      min={editWeightUnit === 'kg' ? '20' : '44'}
                      max={editWeightUnit === 'kg' ? '300' : '660'}
                      step={editWeightUnit === 'kg' ? '0.5' : '1'}
                      value={editWeight}
                      onChange={(e) => setEditWeight(e.target.value)}
                      placeholder={getEditWeightPlaceholder()}
                      className={`w-full border focus:border-blue-500 rounded-xl pl-3.5 pr-20 py-2.5 text-sm outline-none transition-colors font-mono ${
                        isDark ? 'bg-[#0B1120] border-slate-700/80 text-white placeholder-slate-500' : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                      }`}
                    />
                    <div className="absolute right-1.5 flex items-center">
                      <div className={`inline-flex rounded-lg p-0.5 border text-[10px] ${
                        isDark ? 'bg-[#131D33] border-slate-700/80' : 'bg-slate-200 border-slate-300'
                      }`}>
                        <button
                          type="button"
                          onClick={() => handleToggleEditWeightUnit('kg')}
                          className={`px-1.5 py-0.5 rounded-md transition-all font-bold cursor-pointer ${
                            editWeightUnit === 'kg'
                              ? 'bg-blue-600 text-white shadow-sm'
                              : isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          kg
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleEditWeightUnit('lbs')}
                          className={`px-1.5 py-0.5 rounded-md transition-all font-bold cursor-pointer ${
                            editWeightUnit === 'lbs'
                              ? 'bg-blue-600 text-white shadow-sm'
                              : isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          lbs
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>


              <div className="pt-2">
                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-[#2563EB] hover:bg-blue-600 active:scale-[0.99] text-white font-medium text-sm flex items-center justify-center transition-all shadow-md shadow-blue-900/40 cursor-pointer"
                >
                  {translateTerm(selectedLanguage, 'Save Changes')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 1.5: Theme Selection */}
      {showThemeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/35 backdrop-blur-md animate-in fade-in duration-200">
          <div className="absolute inset-0" onClick={() => setShowThemeModal(false)} />
          <div className={`relative w-full max-w-sm rounded-2xl border p-5 shadow-2xl z-10 animate-in zoom-in-95 duration-200 flex flex-col max-h-[85dvh] ${
            isDark ? 'bg-[#131D33] border-[#1E2B48] text-white' : 'bg-white border-slate-200 text-slate-900'
          }`}>
            <div className={`flex items-center justify-between pb-3 border-b ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
              <h3 className={`text-base sm:text-lg font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                {translateTerm(selectedLanguage, 'Select Theme')}
              </h3>
              <button
                type="button"
                onClick={() => setShowThemeModal(false)}
                className={`p-1 rounded-lg transition-colors cursor-pointer ${isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'}`}
              >
                <X className="w-5 h-5 stroke-[2]" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 py-3 custom-scrollbar pr-1">
              {APP_THEMES.map((th) => {
                const isSelected = currentThemeId === th.id;
                return (
                  <button
                    key={th.id}
                    type="button"
                    onClick={() => {
                      if (onSelectTheme) {
                        onSelectTheme(th.id);
                      } else if (setIsDark) {
                        setIsDark(th.mode === 'dark');
                      }
                      if (onUpdateProfile) {
                        onUpdateProfile({ theme: th.id });
                      }
                      setShowThemeModal(false);
                    }}
                    className={`w-full px-3.5 py-3 rounded-xl text-left flex items-center justify-between text-sm transition-all cursor-pointer border ${
                      isSelected
                        ? isDark
                          ? 'bg-blue-600/20 text-blue-300 font-semibold border-blue-500/40'
                          : 'bg-blue-50 text-blue-700 font-semibold border-blue-300'
                        : isDark
                        ? 'text-slate-300 border-transparent hover:bg-white/5'
                        : 'text-slate-700 border-transparent hover:bg-slate-100'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex items-center -space-x-1.5 shrink-0">
                        {th.previewColors.map((color, idx) => (
                          <span
                            key={idx}
                            className="w-5 h-5 rounded-full border border-white/25 shadow-sm"
                            style={{ backgroundColor: color }}
                          />
                        ))}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate">{translateTerm(selectedLanguage, th.name)}</div>
                        <div className={`text-[10px] font-medium uppercase tracking-wider ${
                          isDark ? 'text-slate-400' : 'text-slate-500'
                        }`}>
                          {translateTerm(selectedLanguage, th.mode === 'dark' ? 'Dark' : 'Light')}
                        </div>
                      </div>
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-blue-400 stroke-[2.5] shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Language Selection */}
      {showLanguageModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/35 backdrop-blur-md animate-in fade-in duration-200">
          <div className="absolute inset-0" onClick={() => setShowLanguageModal(false)} />
          <div className={`relative w-full max-w-sm rounded-2xl border p-5 shadow-2xl z-10 animate-in zoom-in-95 duration-200 flex flex-col max-h-[85dvh] ${
            isDark ? 'bg-[#131D33] border-[#1E2B48] text-white' : 'bg-white border-slate-200 text-slate-900'
          }`}>
            <div className={`flex items-center justify-between pb-3 border-b ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
              <h3 className={`text-base sm:text-lg font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                {translateTerm(selectedLanguage, 'Select Language')}
              </h3>
              <button
                type="button"
                onClick={() => setShowLanguageModal(false)}
                className={`p-1 rounded-lg transition-colors ${isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'}`}
              >
                <X className="w-5 h-5 stroke-[2]" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-1.5 py-3 custom-scrollbar pr-1">
              {LANGUAGES.map((lang) => {
                const isSelected = selectedLanguage === lang.code;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => {
                      setSelectedLanguage(lang.code);
                      if (onUpdateProfile) onUpdateProfile({ language: lang.code });
                      setShowLanguageModal(false);
                    }}
                    className={`w-full px-3.5 py-2.5 rounded-xl text-left flex items-center justify-between text-sm transition-colors ${
                      isSelected 
                        ? isDark
                          ? 'bg-blue-600/20 text-blue-400 font-semibold border border-blue-500/30'
                          : 'bg-blue-50 text-blue-700 font-semibold border border-blue-300'
                        : isDark
                        ? 'text-slate-300 hover:bg-white/5'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span>{lang.name}</span>
                    {isSelected && <Check className={`w-4 h-4 stroke-[2.5] ${isDark ? 'text-blue-400' : 'text-blue-600'}`} />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Modal 3: Alarm Sound Selection with Audio Preview */}
      {showAlarmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/35 backdrop-blur-md animate-in fade-in duration-200">
          <div className="absolute inset-0" onClick={() => setShowAlarmModal(false)} />
          <div className={`relative w-full max-w-sm rounded-2xl border p-5 shadow-2xl z-10 animate-in zoom-in-95 duration-200 flex flex-col max-h-[85dvh] ${
            isDark ? 'bg-[#131D33] border-[#1E2B48] text-white' : 'bg-white border-slate-200 text-slate-900'
          }`}>
            <div className={`flex items-center justify-between pb-3 border-b ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
              <h3 className={`text-base sm:text-lg font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                {translateTerm(selectedLanguage, 'Select Alarm Sound')}
              </h3>
              <button
                type="button"
                onClick={() => {
                  if (previewTimeoutRef.current) {
                    clearTimeout(previewTimeoutRef.current);
                    previewTimeoutRef.current = null;
                  }
                  if (audioStopRef.current) audioStopRef.current.stop();
                  setPlayingSoundId(null);
                  setShowAlarmModal(false);
                }}
                className={`p-1 rounded-lg transition-colors ${isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'}`}
              >
                <X className="w-5 h-5 stroke-[2]" />
              </button>
            </div>

            <input
              type="file"
              ref={customAudioInputRef}
              onChange={handleCustomAudioUpload}
              accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac"
              className="hidden"
            />

            {/* Custom Sound Card */}
            <div className={`py-2.5 border-b ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
              {customSoundName ? (
                <div
                  className={`px-3 py-2.5 rounded-xl flex items-center justify-between transition-colors ${
                    selectedAlarm === 'custom'
                      ? isDark
                        ? 'bg-blue-500/15 border border-blue-500/30 text-blue-300 font-semibold'
                        : 'bg-blue-50 border border-blue-300 text-blue-700 font-semibold'
                      : isDark
                      ? 'bg-white/5 border border-slate-800 text-slate-300'
                      : 'bg-slate-50 border border-slate-200 text-slate-700'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedAlarm('custom');
                      if (onUpdateProfile) onUpdateProfile({ alarmSound: 'custom' });
                    }}
                    className="flex-1 text-left text-sm py-1 flex items-center gap-2 min-w-0 mr-2"
                  >
                    <Music className={`w-4 h-4 shrink-0 ${isDark ? 'text-blue-400' : 'text-blue-600'}`} />
                    <span className="truncate">{customSoundName}</span>
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border shrink-0 ${
                      isDark ? 'bg-blue-500/20 text-blue-300 border-blue-500/30' : 'bg-blue-100 text-blue-700 border-blue-300'
                    }`}>
                      {translateTerm(selectedLanguage, 'Custom')}
                    </span>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {/* Play/Stop Preview */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handlePlaySound('custom');
                      }}
                      className={`p-1.5 rounded-lg text-xs transition-colors ${
                        playingSoundId === 'custom'
                          ? 'bg-rose-500/20 text-rose-400 animate-pulse'
                          : isDark ? 'text-slate-400 hover:text-white hover:bg-white/10' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200'
                      }`}
                      title={playingSoundId === 'custom' ? translateTerm(selectedLanguage, 'Stop') : translateTerm(selectedLanguage, 'Play')}
                      aria-label={playingSoundId === 'custom' ? translateTerm(selectedLanguage, 'Stop') : translateTerm(selectedLanguage, 'Play')}
                    >
                      {playingSoundId === 'custom' ? <Square className="w-3.5 h-3.5 fill-current" /> : <Volume2 className="w-3.5 h-3.5" />}
                    </button>

                    {/* Replace Custom Sound */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        customAudioInputRef.current?.click();
                      }}
                      className={`p-1.5 rounded-lg text-xs transition-colors ${
                        isDark ? 'text-slate-400 hover:text-blue-400 hover:bg-white/10' : 'text-slate-500 hover:text-blue-600 hover:bg-slate-200'
                      }`}
                      title={translateTerm(selectedLanguage, 'Replace Sound')}
                      aria-label={translateTerm(selectedLanguage, 'Replace Sound')}
                    >
                      <Upload className="w-3.5 h-3.5" />
                    </button>

                    {/* Delete Custom Sound */}
                    <button
                      type="button"
                      onClick={handleRemoveCustomAudio}
                      className={`p-1.5 rounded-lg text-xs transition-colors ${
                        isDark ? 'text-slate-400 hover:text-rose-400 hover:bg-white/10' : 'text-slate-500 hover:text-rose-600 hover:bg-slate-200'
                      }`}
                      title={translateTerm(selectedLanguage, 'Remove Sound')}
                      aria-label={translateTerm(selectedLanguage, 'Remove Sound')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>

                    {selectedAlarm === 'custom' && <Check className={`w-4 h-4 stroke-[2.5] ${isDark ? 'text-blue-400' : 'text-blue-600'}`} />}
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => customAudioInputRef.current?.click()}
                  className={`w-full px-3.5 py-2.5 rounded-xl border border-dashed flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold transition-all active:scale-[0.99] ${
                    isDark ? 'border-blue-500/40 bg-blue-500/10 hover:bg-blue-500/20 text-blue-300' : 'border-blue-300 bg-blue-50 hover:bg-blue-100 text-blue-700'
                  }`}
                >
                  <Upload className={`w-4 h-4 ${isDark ? 'text-blue-400' : 'text-blue-600'}`} />
                  <span>{translateTerm(selectedLanguage, 'Upload Custom Sound')}</span>
                  <span className={`text-[10px] font-normal ${isDark ? 'text-blue-400/80' : 'text-blue-600/80'}`}>({translateTerm(selectedLanguage, 'MP3, WAV, M4A')})</span>
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto space-y-1.5 py-3 custom-scrollbar pr-1">
              {ALARM_SOUNDS.map((snd) => {
                const isSelected = selectedAlarm === snd.id;
                const isPlaying = playingSoundId === snd.id;

                return (
                  <div
                    key={snd.id}
                    className={`px-3 py-2 rounded-xl flex items-center justify-between transition-colors ${
                      isSelected 
                        ? isDark
                          ? 'bg-blue-500/15 border border-blue-500/30 text-blue-300 font-semibold'
                          : 'bg-blue-50 border border-blue-300 text-blue-700 font-semibold'
                        : isDark
                        ? 'text-slate-300 hover:bg-white/5'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedAlarm(snd.id);
                        if (onUpdateProfile) onUpdateProfile({ alarmSound: snd.id });
                      }}
                      className="flex-1 text-left text-sm py-1 flex items-center gap-2"
                    >
                      <span>{translateTerm(selectedLanguage, snd.name)}</span>
                    </button>

                    <div className="flex items-center gap-2">
                      {/* Play/Stop Preview */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handlePlaySound(snd.id);
                        }}
                        className={`p-1.5 rounded-lg text-xs transition-colors ${
                          isPlaying 
                            ? 'bg-rose-500/20 text-rose-400 animate-pulse' 
                            : isDark ? 'text-slate-400 hover:text-white hover:bg-white/10' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200'
                        }`}
                        title={isPlaying ? translateTerm(selectedLanguage, 'Stop') : translateTerm(selectedLanguage, 'Play')}
                        aria-label={isPlaying ? translateTerm(selectedLanguage, 'Stop') : translateTerm(selectedLanguage, 'Play')}
                      >
                        {isPlaying ? <Square className="w-3.5 h-3.5 fill-current" /> : <Volume2 className="w-3.5 h-3.5" />}
                      </button>

                      {isSelected && <Check className={`w-4 h-4 stroke-[2.5] ${isDark ? 'text-blue-400' : 'text-blue-600'}`} />}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className={`pt-2 border-t ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
              <button
                type="button"
                onClick={() => {
                  if (previewTimeoutRef.current) {
                    clearTimeout(previewTimeoutRef.current);
                    previewTimeoutRef.current = null;
                  }
                  if (audioStopRef.current) audioStopRef.current.stop();
                  setPlayingSoundId(null);
                  setShowAlarmModal(false);
                }}
                className="w-full py-2.5 rounded-xl bg-[#284A8A] hover:bg-[#3158A3] text-white font-medium text-sm transition-colors"
              >
                {translateTerm(selectedLanguage, 'Close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 4: About TaskMaster & Feedback */}
      {showAboutModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-md animate-in fade-in duration-200">
          <div className="absolute inset-0" onClick={() => setShowAboutModal(false)} />
          <div
            className={`relative w-full ${
              aboutTab === 'feedback' ? 'max-w-[420px]' : 'max-w-[350px]'
            } max-h-[90dvh] overflow-y-auto custom-scrollbar rounded-2xl border p-5 sm:p-6 shadow-2xl z-10 animate-in zoom-in-95 duration-200 ${
              isDark
                ? 'bg-[#131D33] border-[#1E2B48] text-white'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            {aboutTab === 'about' ? (
              <div className="text-center">
                <div
                  className={`w-14 h-14 rounded-2xl border flex items-center justify-center mx-auto mb-3 ${
                    isDark
                      ? 'bg-blue-500/20 border-blue-500/30 text-blue-400'
                      : 'bg-blue-50 border-blue-200 text-blue-600'
                  }`}
                >
                  <Info className="w-7 h-7" />
                </div>

                <h3 className={`text-xl font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  TaskMaster
                </h3>
                <p
                  className={`text-xs font-semibold mt-0.5 ${
                    isDark ? 'text-blue-400' : 'text-blue-600'
                  }`}
                >
                  Version {installedVersion}
                </p>

                <p
                  className={`text-xs mt-3 leading-relaxed ${
                    isDark ? 'text-slate-300' : 'text-slate-600'
                  }`}
                >
                  {translateTerm(
                    selectedLanguage,
                    'Your personalized habit tracking, fitness workout companion, and study productivity system.'
                  )}
                </p>

                <div
                  className={`mt-4 pt-3 border-t ${
                    isDark ? 'border-slate-800/80' : 'border-slate-200'
                  }`}
                >
                  <p
                    className={`text-[11px] font-semibold ${
                      isDark ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    {translateTerm(selectedLanguage, 'Developed by RK')}
                  </p>
                </div>

                <div className="mt-4 space-y-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAboutTab('feedback');
                      setFeedbackSubmitted(null);
                      setFeedbackError(null);
                    }}
                    className={`w-full py-2.5 px-3 rounded-xl border font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                      isDark
                        ? 'bg-[#0B1120] border-blue-500/35 text-blue-300 hover:bg-blue-950/60'
                        : 'bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100'
                    }`}
                  >
                    <MessageSquare className="w-4 h-4" />
                    <span>{translateTerm(selectedLanguage, 'Send Feedback')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAboutModal(false)}
                    className="w-full py-2.5 rounded-xl bg-[#284A8A] hover:bg-[#3158A3] text-white font-medium text-sm transition-colors cursor-pointer"
                  >
                    {translateTerm(selectedLanguage, 'Close')}
                  </button>
                </div>
              </div>
            ) : (
              <div className="text-left">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <button
                    type="button"
                    onClick={() => setAboutTab('about')}
                    className={`inline-flex items-center gap-1 text-xs font-semibold transition-colors cursor-pointer ${
                      isDark
                        ? 'text-blue-400 hover:text-blue-300'
                        : 'text-blue-600 hover:text-blue-700'
                    }`}
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>{translateTerm(selectedLanguage, 'Back')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAboutModal(false)}
                    aria-label="Close Feedback dialog"
                    className={`p-1 rounded-lg transition-colors cursor-pointer ${
                      isDark
                        ? 'text-slate-400 hover:text-white'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <p
                  className={`text-[11px] font-bold uppercase tracking-widest ${
                    isDark ? 'text-blue-400' : 'text-blue-600'
                  }`}
                >
                  TELL US
                </p>
                <h3 className="text-2xl font-bold tracking-tight mt-1">Feedback</h3>
                <p
                  className={`text-xs leading-relaxed mt-1.5 ${
                    isDark ? 'text-slate-300' : 'text-slate-600'
                  }`}
                >
                  The TaskMaster team reads every message and uses it to fix problems and improve the app.
                </p>

                {feedbackSubmitted ? (
                  <div
                    className={`mt-5 rounded-xl border p-4 space-y-2.5 ${
                      isDark
                        ? 'bg-[#0B1120] border-blue-500/30'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <p
                      className={`text-[11px] font-bold uppercase tracking-wider ${
                        isDark ? 'text-emerald-400' : 'text-emerald-600'
                      }`}
                    >
                      THANK YOU
                    </p>
                    <h4 className="text-base font-bold">Feedback submitted</h4>
                    <p
                      className={`text-xs leading-relaxed ${
                        isDark ? 'text-slate-300' : 'text-slate-600'
                      }`}
                    >
                      {feedbackSubmitted.syncedToCloud
                        ? 'Your message has been sent to the TaskMaster Admin Console.'
                        : 'Your message was saved locally while offline.'}
                    </p>
                    <div className="pt-2 flex flex-col sm:flex-row gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setFeedbackMessage('');
                          setFeedbackSubmitted(null);
                          setFeedbackError(null);
                        }}
                        className={`flex-1 py-2 px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                          isDark
                            ? 'bg-[#131D33] border-blue-900/40 text-slate-200 hover:bg-[#1A2846]'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        Send Another
                      </button>
                      <button
                        type="button"
                        onClick={() => setAboutTab('about')}
                        className="flex-1 py-2 px-3 rounded-xl bg-[#284A8A] hover:bg-[#3158A3] text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        Back to About
                      </button>
                    </div>
                  </div>
                ) : (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const trimmed = feedbackMessage.trim();
                      if (!trimmed || feedbackSubmitting) return;
                      setFeedbackSubmitting(true);
                      setFeedbackError(null);
                      const res = await submitAppFeedback({
                        uid: authUser?.id,
                        username: authUser?.username,
                        email: authUser?.email,
                        category: feedbackCategory,
                        message: trimmed,
                      });
                      setFeedbackSubmitting(false);
                      if (res.ok) {
                        setFeedbackMessage('');
                        setFeedbackSubmitted({ syncedToCloud: res.syncedToCloud });
                        if (isAdminAccount) {
                          void loadAdminFeedback();
                        }
                      } else {
                        setFeedbackError(res.error || 'Could not send feedback. Please try again.');
                      }
                    }}
                    className="mt-5 space-y-4"
                  >
                    <div>
                      <p
                        className={`text-[11px] font-bold uppercase tracking-wider mb-2 ${
                          isDark ? 'text-slate-400' : 'text-slate-500'
                        }`}
                      >
                        WHAT IS IT ABOUT
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {(
                          [
                            { id: 'bug', label: 'BUG' },
                            { id: 'wrong_data', label: 'WRONG DATA' },
                            { id: 'idea', label: 'IDEA' },
                            { id: 'other', label: 'OTHER' },
                          ] as const
                        ).map((cat) => {
                          const isSelected = feedbackCategory === cat.id;
                          return (
                            <button
                              key={cat.id}
                              type="button"
                              onClick={() => setFeedbackCategory(cat.id)}
                              className={`py-2 px-2 rounded-xl border text-[11px] font-bold uppercase tracking-wider transition-colors cursor-pointer text-center whitespace-nowrap ${
                                isSelected
                                  ? 'bg-[#284A8A] border-blue-400 text-white shadow-sm'
                                  : isDark
                                  ? 'bg-[#0B1120] border-blue-900/40 text-slate-300 hover:border-blue-500/50'
                                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-blue-300'
                              }`}
                            >
                              {cat.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="about-feedback-message"
                        className={`block text-[11px] font-bold uppercase tracking-wider mb-2 ${
                          isDark ? 'text-slate-400' : 'text-slate-500'
                        }`}
                      >
                        MESSAGE
                      </label>
                      <textarea
                        id="about-feedback-message"
                        value={feedbackMessage}
                        onChange={(e) => setFeedbackMessage(e.target.value.slice(0, 2000))}
                        maxLength={2000}
                        rows={5}
                        placeholder="What went wrong, or what would help? Which screen, habit, workout, or day."
                        className={`w-full rounded-xl border p-3 text-xs sm:text-sm leading-relaxed outline-none resize-y transition-colors ${
                          isDark
                            ? 'bg-[#0B1120] border-blue-900/40 text-white placeholder:text-slate-500 focus:border-blue-500'
                            : 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:border-blue-500'
                        }`}
                      />
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        {feedbackError ? (
                          <span className="text-[11px] text-rose-400">{feedbackError}</span>
                        ) : (
                          <span />
                        )}
                        <span
                          className={`text-[11px] font-mono tabular-nums ${
                            isDark ? 'text-slate-400' : 'text-slate-500'
                          }`}
                        >
                          {feedbackMessage.length} / 2000
                        </span>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={!feedbackMessage.trim() || feedbackSubmitting}
                      className={`w-full py-2.5 rounded-xl font-semibold text-xs uppercase tracking-widest transition-colors ${
                        !feedbackMessage.trim() || feedbackSubmitting
                          ? isDark
                            ? 'bg-slate-700/70 text-slate-400 cursor-not-allowed'
                            : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                          : 'bg-[#284A8A] hover:bg-[#3158A3] text-white cursor-pointer'
                      }`}
                    >
                      {feedbackSubmitting ? 'SENDING...' : 'SEND'}
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal 4A-Admin: Review User Feedback */}
      {isAdminAccount && showReviewFeedbackModal && (() => {
        const filteredFeedback = adminFeedbackItems.filter((item) =>
          adminFeedbackFilter === 'all' ? true : item.status === adminFeedbackFilter
        );
        const newCount = adminFeedbackItems.filter((i) => i.status === 'new').length;
        const reviewedCount = adminFeedbackItems.filter((i) => i.status === 'reviewed').length;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/45 backdrop-blur-md animate-in fade-in duration-200">
            <div className="absolute inset-0" onClick={() => setShowReviewFeedbackModal(false)} />
            <div
              className={`relative w-full max-w-xl max-h-[88dvh] flex flex-col rounded-2xl border p-4 sm:p-5 shadow-2xl z-10 animate-in zoom-in-95 duration-200 ${
                isDark
                  ? 'bg-[#131D33] border-[#1E2B48] text-white'
                  : 'bg-white border-slate-200 text-slate-900'
              }`}
            >
              <div
                className={`flex items-center justify-between gap-2 pb-3 border-b shrink-0 ${
                  isDark ? 'border-slate-800' : 'border-slate-200'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center border shrink-0 ${
                      isDark
                        ? 'bg-blue-500/15 border-blue-500/30 text-blue-400'
                        : 'bg-blue-50 border-blue-200 text-blue-600'
                    }`}
                  >
                    <MessageSquare className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base font-bold truncate">Review Feedback</h3>
                    <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      {adminFeedbackItems.length} total · {newCount} new · {reviewedCount} reviewed
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void loadAdminFeedback()}
                    disabled={adminFeedbackLoading}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                      isDark
                        ? 'bg-[#0B1120] border-blue-900/40 text-slate-200 hover:bg-[#1A2846]'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${adminFeedbackLoading ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowReviewFeedbackModal(false)}
                    aria-label="Close Review Feedback"
                    className={`p-1.5 rounded-lg cursor-pointer ${
                      isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1.5 py-3 shrink-0">
                {(
                  [
                    { id: 'all', label: `All (${adminFeedbackItems.length})` },
                    { id: 'new', label: `New (${newCount})` },
                    { id: 'reviewed', label: `Reviewed (${reviewedCount})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setAdminFeedbackFilter(f.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      adminFeedbackFilter === f.id
                        ? 'bg-[#284A8A] text-white'
                        : isDark
                        ? 'bg-[#0B1120] text-slate-400 hover:text-white'
                        : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {adminFeedbackNotice && (
                <div
                  className={`mb-3 rounded-xl border px-3 py-2 text-[11px] shrink-0 ${
                    isDark
                      ? 'bg-amber-950/30 border-amber-500/30 text-amber-200'
                      : 'bg-amber-50 border-amber-200 text-amber-800'
                  }`}
                >
                  {adminFeedbackNotice}
                </div>
              )}

              <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar space-y-2.5 pr-0.5">
                {adminFeedbackLoading ? (
                  <div className="py-10 text-center text-xs text-slate-400">
                    Loading feedback submissions...
                  </div>
                ) : filteredFeedback.length === 0 ? (
                  <div className="py-10 text-center">
                    <MessageSquare
                      className={`w-8 h-8 mx-auto mb-2 ${
                        isDark ? 'text-slate-500' : 'text-slate-400'
                      }`}
                    />
                    <p className="text-xs font-semibold">No feedback submissions here</p>
                    <p className={`text-[11px] mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      Messages submitted from About TaskMaster → Send Feedback will appear here.
                    </p>
                  </div>
                ) : (
                  filteredFeedback.map((item) => {
                    const catLabel = item.category.replace('_', ' ').toUpperCase();
                    const isReviewed = item.status === 'reviewed';
                    return (
                      <div
                        key={item.id}
                        className={`rounded-xl border p-3.5 space-y-2 ${
                          isDark
                            ? 'bg-[#0B1120] border-blue-900/35'
                            : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wider uppercase ${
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
                              {catLabel}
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
                          <span
                            className={`text-[10px] tabular-nums ${
                              isDark ? 'text-slate-400' : 'text-slate-500'
                            }`}
                          >
                            {new Date(item.createdAtIso).toLocaleString()}
                          </span>
                        </div>

                        <p className="text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words">
                          {item.message}
                        </p>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-blue-900/20">
                          <div
                            className={`text-[11px] truncate ${
                              isDark ? 'text-slate-400' : 'text-slate-500'
                            }`}
                          >
                            {item.email || (item.username ? `@${item.username}` : item.uid)}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                const nextStatus = isReviewed ? 'new' : 'reviewed';
                                setAdminFeedbackItems((prev) =>
                                  prev.map((x) =>
                                    x.id === item.id ? { ...x, status: nextStatus } : x
                                  )
                                );
                                await updateFeedbackStatusForAdmin(item, nextStatus);
                              }}
                              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                                isReviewed
                                  ? isDark
                                    ? 'bg-[#131D33] border-blue-900/40 text-slate-300 hover:text-white'
                                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                                  : 'bg-emerald-600 hover:bg-emerald-500 border-emerald-500 text-white'
                              }`}
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              <span>{isReviewed ? 'Mark New' : 'Mark Reviewed'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                setAdminFeedbackItems((prev) =>
                                  prev.filter((x) => x.id !== item.id)
                                );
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
            </div>
          </div>
        );
      })()}

      {/* Admin New Update Publisher Modal */}
      {isAdminAccount && (
        <AdminNewUpdateModal
          isOpen={showNewUpdateModal}
          isDark={isDark}
          onClose={() => setShowNewUpdateModal(false)}
          onPreviewPopup={onPreviewAppUpdate}
        />
      )}

      {/* iOS Offline Install Guide */}
      {showIOSInstallGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="absolute inset-0" onClick={() => setShowIOSInstallGuide(false)} />
          <div
            className={`relative z-10 w-full max-w-sm max-h-[90dvh] overflow-y-auto rounded-2xl p-6 shadow-xl border ${
              isDark
                ? 'bg-[#131D33] border-blue-900/40 text-white'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <h3 className="text-base font-bold">Install TaskMaster Offline</h3>
            <p className={`mt-2 text-xs leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
              1. Tap the <strong>Share</strong> button in Safari.
              <br />
              2. Scroll down and tap <strong>Add to Home Screen</strong> for instant offline access.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSInstallGuide(false)}
              className="mt-4 w-full min-h-[42px] rounded-xl bg-[#284A8A] hover:bg-[#3158A3] py-2.5 text-xs font-bold text-white cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}

      {/* Modal 4B: Break & Sunday X Mark Settings */}
      {showBreakModal && (() => {
        const monthStart = startOfMonth(breakCalendarMonth);
        const monthEnd = endOfMonth(breakCalendarMonth);
        const calStart = startOfWeek(monthStart);
        const calEnd = endOfWeek(monthEnd);
        const calendarDays = eachDayOfInterval({ start: calStart, end: calEnd });
        const viewedMonthKey = format(breakCalendarMonth, 'yyyy-MM');
        const viewedMonthBreaks = activeBreakSettings.breakDates.filter(d => d.startsWith(viewedMonthKey));
        const todayIsSundayBreak = activeBreakSettings.sundayBreakEnabled && new Date().getDay() === 0;
        const todayIsManualBreak = activeBreakSettings.breakDates.includes(todayDateStr);

        const toggleDateBreak = (dateStr: string) => {
          if (!onUpdateBreakSettings) return;
          setBreakLimitNotice(false);
          const exists = activeBreakSettings.breakDates.includes(dateStr);
          if (exists) {
            onUpdateBreakSettings({
              ...activeBreakSettings,
              breakDates: activeBreakSettings.breakDates.filter(d => d !== dateStr),
            });
          } else {
            const monthKey = dateStr.slice(0, 7);
            const monthCount = activeBreakSettings.breakDates.filter(d => d.startsWith(monthKey)).length;
            if (monthCount >= MAX_MONTHLY_BREAK_DAYS) {
              setBreakLimitNotice(true);
              return;
            }
            onUpdateBreakSettings({
              ...activeBreakSettings,
              breakDates: sanitizeBreakDates([...activeBreakSettings.breakDates, dateStr]),
            });
          }
        };

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/40 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto">
            <div className="absolute inset-0" onClick={() => setShowBreakModal(false)} />
            <div className={`relative w-full max-w-md rounded-2xl border p-4 sm:p-5 shadow-2xl z-10 animate-in zoom-in-95 duration-200 my-auto max-h-[90dvh] overflow-y-auto custom-scrollbar ${
              isDark ? 'bg-[#131D33] border-[#1E2B48] text-white' : 'bg-white border-slate-200 text-slate-900'
            }`}>
              <div className={`flex items-center justify-between pb-3 border-b ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                <div className="flex items-center gap-2">
                  <Calendar className={`w-5 h-5 ${isDark ? 'text-rose-400' : 'text-rose-600'}`} />
                  <h3 className="text-base font-bold">Break &amp; Sunday</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowBreakModal(false)}
                  className={`p-1 rounded-lg transition-colors cursor-pointer ${isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'}`}
                >
                  <X className="w-5 h-5 stroke-[2]" />
                </button>
              </div>

              <div className="space-y-4 pt-4">
                {/* Sunday Break Toggle */}
                <button
                  type="button"
                  onClick={() =>
                    onUpdateBreakSettings?.({
                      ...activeBreakSettings,
                      sundayBreakEnabled: !activeBreakSettings.sundayBreakEnabled,
                    })
                  }
                  className={`w-full p-3.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-all cursor-pointer ${
                    activeBreakSettings.sundayBreakEnabled
                      ? isDark
                        ? 'bg-rose-500/15 border-rose-400/50'
                        : 'bg-rose-50 border-rose-300'
                      : isDark
                      ? 'bg-[#0B1120] border-blue-900/30 hover:border-blue-700/50'
                      : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold">Sunday Break</span>
                      <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                        activeBreakSettings.sundayBreakEnabled
                          ? 'bg-rose-500/25 text-rose-400'
                          : isDark ? 'bg-slate-800 text-slate-400' : 'bg-slate-200 text-slate-500'
                      }`}>
                        {activeBreakSettings.sundayBreakEnabled ? 'ON' : 'OFF'}
                      </span>
                    </div>
                    <p className={`text-[11px] leading-snug mt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      Marks every Sunday with an X in the task table. Streak and Rank stay the same without decreasing.
                    </p>
                  </div>
                  <div className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 ${
                    activeBreakSettings.sundayBreakEnabled
                      ? 'bg-rose-500'
                      : isDark ? 'bg-slate-700' : 'bg-slate-300'
                  }`}>
                    <div className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                      activeBreakSettings.sundayBreakEnabled ? 'translate-x-5' : 'translate-x-0'
                    }`} />
                  </div>
                </button>

                {/* Monthly 3-Day Break Allowance */}
                <div className={`rounded-xl border p-3.5 ${
                  isDark ? 'bg-[#0B1120] border-blue-900/30' : 'bg-slate-50 border-slate-200'
                }`}>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div>
                      <div className="text-sm font-bold">Monthly Break Days</div>
                      <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        Take up to 3 break days per month. Streak &amp; Rank stay unchanged.
                      </p>
                    </div>
                    <span className={`text-xs font-bold px-2.5 py-1 rounded-full shrink-0 ${
                      viewedMonthBreaks.length >= MAX_MONTHLY_BREAK_DAYS
                        ? 'bg-amber-500/20 text-amber-400'
                        : isDark ? 'bg-blue-500/20 text-blue-300' : 'bg-blue-100 text-blue-700'
                    }`}>
                      {viewedMonthBreaks.length} / {MAX_MONTHLY_BREAK_DAYS} Used
                    </span>
                  </div>

                  {/* Quick Today Break Button */}
                  <button
                    type="button"
                    disabled={todayIsSundayBreak}
                    onClick={() => toggleDateBreak(todayDateStr)}
                    className={`w-full mb-3 py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                      todayIsManualBreak
                        ? 'bg-rose-500/20 border-rose-500/40 text-rose-400 hover:bg-rose-500/30'
                        : isDark
                        ? 'bg-[#131D33] border-blue-800/50 text-blue-300 hover:bg-blue-900/30'
                        : 'bg-white border-slate-300 text-blue-700 hover:bg-blue-50'
                    }`}
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>
                      {todayIsSundayBreak
                        ? 'Today is already protected (Sunday Break)'
                        : todayIsManualBreak
                        ? `Cancel Today's Break (${todayDateStr})`
                        : `Take Break Today (${todayDateStr})`}
                    </span>
                  </button>

                  {breakLimitNotice && (
                    <div className="mb-2.5 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-400 px-2.5 py-1.5 text-[11px] font-medium text-center">
                      Maximum {MAX_MONTHLY_BREAK_DAYS} break days allowed for {format(breakCalendarMonth, 'MMMM yyyy')}. Tap a selected date to remove it first.
                    </div>
                  )}

                  {/* Mini Calendar Picker */}
                  <div className="flex items-center justify-between mb-2">
                    <button
                      type="button"
                      onClick={() => {
                        setBreakLimitNotice(false);
                        setBreakCalendarMonth(prev => subMonths(prev, 1));
                      }}
                      className={`p-1 rounded-lg transition-colors cursor-pointer ${isDark ? 'hover:bg-white/10 text-slate-300' : 'hover:bg-slate-200 text-slate-600'}`}
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className="text-xs font-bold uppercase tracking-wider">
                      {format(breakCalendarMonth, 'MMMM yyyy')}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setBreakLimitNotice(false);
                        setBreakCalendarMonth(prev => addMonths(prev, 1));
                      }}
                      className={`p-1 rounded-lg transition-colors cursor-pointer ${isDark ? 'hover:bg-white/10 text-slate-300' : 'hover:bg-slate-200 text-slate-600'}`}
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-7 gap-1 text-center mb-1">
                    {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((wd, idx) => (
                      <div key={idx} className={`text-[10px] font-bold py-0.5 ${idx === 0 && activeBreakSettings.sundayBreakEnabled ? 'text-rose-400' : isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                        {wd}
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-7 gap-1">
                    {calendarDays.map(day => {
                      const dStr = format(day, 'yyyy-MM-dd');
                      const inMonth = isSameMonth(day, breakCalendarMonth);
                      const isSun = day.getDay() === 0 && activeBreakSettings.sundayBreakEnabled;
                      const isSelectedBreak = activeBreakSettings.breakDates.includes(dStr);
                      const isTodayCell = dStr === todayDateStr;
                      return (
                        <button
                          key={dStr}
                          type="button"
                          disabled={!inMonth || isSun}
                          onClick={() => toggleDateBreak(dStr)}
                          title={
                            isSun
                              ? 'Sunday Break (X)'
                              : isSelectedBreak
                              ? 'Click to remove break day'
                              : 'Click to mark break day (X)'
                          }
                          className={`relative h-8 rounded-lg text-xs font-semibold flex items-center justify-center transition-all ${
                            !inMonth
                              ? 'opacity-20 cursor-default'
                              : isSun
                              ? 'bg-rose-500/15 text-rose-400 border border-rose-500/30 cursor-default'
                              : isSelectedBreak
                              ? 'bg-rose-500 text-white shadow-sm cursor-pointer'
                              : isTodayCell
                              ? isDark
                                ? 'bg-blue-600/25 border border-blue-400 text-white hover:bg-rose-500/20 cursor-pointer'
                                : 'bg-blue-50 border border-blue-400 text-blue-700 hover:bg-rose-50 cursor-pointer'
                              : isDark
                              ? 'bg-[#131D33] text-slate-300 hover:bg-blue-900/40 cursor-pointer'
                              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer'
                          }`}
                        >
                          <span>{format(day, 'd')}</span>
                          {(isSun || isSelectedBreak) && (
                            <span className="absolute top-0.5 right-0.5 text-[8px] font-black leading-none">
                              ✕
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {viewedMonthBreaks.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-3">
                      {viewedMonthBreaks.map(dStr => (
                        <button
                          key={dStr}
                          type="button"
                          onClick={() => toggleDateBreak(dStr)}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold cursor-pointer ${
                            isDark ? 'bg-rose-500/20 text-rose-300 hover:bg-rose-500/30' : 'bg-rose-100 text-rose-700 hover:bg-rose-200'
                          }`}
                        >
                          <span>{dStr}</span>
                          <X className="w-3 h-3" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-4">
                <button
                  type="button"
                  onClick={() => setShowBreakModal(false)}
                  className="w-full py-2.5 rounded-xl bg-[#284A8A] hover:bg-[#3158A3] text-white font-medium text-sm transition-colors cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal 5: Rank Tiers & Permanent Badge Vault */}
      {showRankModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/40 backdrop-blur-md animate-in fade-in duration-200">
          <div
            className="absolute inset-0"
            onClick={() => {
              setShowRankModal(false);
              setShowRankInfo(false);
              setDetailBadgeTier(null);
            }}
          />
          <div className={`relative w-full max-w-lg rounded-2xl border p-4 sm:p-5 shadow-2xl z-10 animate-in zoom-in-95 duration-200 flex flex-col max-h-[88dvh] ${
            isDark ? 'bg-[#131D33] border-[#1E2B48] text-white' : 'bg-white border-slate-200 text-slate-900'
          }`}>
            {/* Modal Header */}
            <div className={`flex items-center justify-between pb-3 border-b shrink-0 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
              <div className="flex items-center gap-2">
                <Trophy className={`w-5 h-5 ${isDark ? 'text-blue-400' : 'text-blue-600'}`} />
                <h3 className={`text-base sm:text-lg font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  {translateTerm(selectedLanguage, 'World Rank & Tiers')}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setShowRankInfo((prev) => {
                      const next = !prev;
                      if (next && rankScrollRef.current) {
                        rankScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
                      }
                      return next;
                    });
                  }}
                  title="How the ranking system works"
                  aria-label="How the ranking system works"
                  className={`w-6 h-6 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
                    showRankInfo
                      ? 'bg-blue-500 border-blue-500 text-white'
                      : isDark
                      ? 'bg-blue-500/15 border-blue-500/30 text-blue-300 hover:bg-blue-500/25'
                      : 'bg-blue-50 border-blue-200 text-blue-600 hover:bg-blue-100'
                  }`}
                >
                  <Info className="w-3.5 h-3.5" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowRankModal(false);
                  setShowRankInfo(false);
                  setDetailBadgeTier(null);
                }}
                className={`p-1 rounded-lg transition-colors cursor-pointer ${isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'}`}
              >
                <X className="w-5 h-5 stroke-[2]" />
              </button>
            </div>

            {/* Two Section Switcher: User Rank & Ranks */}
            <div className={`grid grid-cols-2 gap-1.5 p-1 rounded-xl border mt-3 shrink-0 ${
              isDark ? 'bg-[#0B1120] border-blue-900/40' : 'bg-slate-100 border-slate-200'
            }`}>
              <button
                type="button"
                onClick={() => setRankModalSection('user_rank')}
                className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  rankModalSection === 'user_rank'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : isDark
                    ? 'text-slate-400 hover:text-white hover:bg-white/5'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                }`}
              >
                <Crown className="w-3.5 h-3.5 shrink-0" />
                <span>{translateTerm(selectedLanguage, 'User Rank')}</span>
                {sortedWorldLeaderboard.length > 0 && (
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] leading-none ${
                    rankModalSection === 'user_rank'
                      ? 'bg-white/20 text-white'
                      : isDark
                      ? 'bg-slate-800 text-slate-300'
                      : 'bg-slate-200 text-slate-700'
                  }`}>
                    {sortedWorldLeaderboard.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setRankModalSection('ranks')}
                className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  rankModalSection === 'ranks'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : isDark
                    ? 'text-slate-400 hover:text-white hover:bg-white/5'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                }`}
              >
                <Award className="w-3.5 h-3.5 shrink-0" />
                <span>{translateTerm(selectedLanguage, 'Ranks')}</span>
                <span className={`px-1.5 py-0.5 rounded-full text-[10px] leading-none ${
                  rankModalSection === 'ranks'
                    ? 'bg-white/20 text-white'
                    : isDark
                    ? 'bg-slate-800 text-slate-300'
                    : 'bg-slate-200 text-slate-700'
                }`}>
                  {ranking.unlockedBadgeCount}/10
                </span>
              </button>
            </div>

            {/* Scrollable Content */}
            <div ref={rankScrollRef} className="flex-1 overflow-y-auto space-y-2.5 py-3 custom-scrollbar pr-1">
              {/* Collapsible How Ranking Works Panel */}
              {showRankInfo && (
                <div className={`mb-1 rounded-xl border p-3.5 text-xs space-y-2 animate-in fade-in duration-150 ${
                  isDark ? 'bg-[#0B1120] border-blue-500/30 text-slate-300' : 'bg-blue-50/70 border-blue-200 text-slate-700'
                }`}>
                  <div className="flex items-center justify-between">
                    <span className={`font-bold text-xs uppercase tracking-wider ${
                      isDark ? 'text-blue-400' : 'text-blue-700'
                    }`}>
                      How the Ranking System Works
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowRankInfo(false)}
                      className={`p-0.5 rounded transition-colors cursor-pointer ${
                        isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <ul className="space-y-1.5 leading-relaxed">
                    <li>
                      <span className="font-semibold text-emerald-400">1. Daily Streak &amp; Star Mark (★):</span> Complete at least <strong>1 daily task</strong> and all <strong>Starred (★) tasks</strong> in a day to increase your streak by +1.
                    </li>
                    <li>
                      <span className="font-semibold text-blue-400">2. Rank Points (+2 Max/Day):</span> Completing all <strong>Starred (★) tasks</strong> earns <strong>+1 point</strong>, and completing at least 1 (or all) <strong>unstarred task</strong> earns <strong>+1 point</strong> (completing both types earns <strong>+2 maximum</strong> per day).
                    </li>
                    <li>
                      <span className="font-semibold text-rose-400">3. Missing Tasks or Star Mark Resets All:</span> If you skip any <strong>Starred (★) task</strong> or miss completing at least 1 task in a day, <strong>both your Rank and streak reset to 0</strong>.
                    </li>
                    <li>
                      <span className="font-semibold text-amber-400">4. Permanent Collection:</span> Reach 14 points for <strong>Awakening</strong> up to <strong>Elite (728+ Pts)</strong>. Earned ranks stay in your collection vault.
                    </li>
                    <li>
                      <span className="font-semibold text-rose-400">5. Break &amp; Sunday:</span> Enable Sunday Break or take up to <strong>3 break days/month</strong> in Profile Settings to keep both Streak and Rank unchanged on rest days (cancel a break in Settings if you want to tick tasks that day).
                    </li>
                  </ul>
                </div>
              )}

              {rankModalSection === 'user_rank' ? (
                <div className="space-y-3">
                  {/* Top Level User Spotlight */}
                  {topLeaderboardUser && (() => {
                    const topTier =
                      RANK_TIERS.find((t) => t.id === topLeaderboardUser.currentRank) ||
                      getRankForStreak(topLeaderboardUser.rankPoints);
                    const isTopMe = Boolean(currentUid && topLeaderboardUser.uid === currentUid);
                    return (
                      <div
                        className={`rounded-2xl border p-3.5 sm:p-4 relative overflow-hidden ${
                          isDark
                            ? 'bg-gradient-to-br from-amber-500/15 via-[#0B1120] to-blue-900/20 border-amber-400/40'
                            : 'bg-gradient-to-br from-amber-50 via-white to-blue-50 border-amber-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-2.5">
                          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-amber-500/20 text-amber-400 border border-amber-400/35">
                            <Crown className="w-3 h-3 shrink-0" />
                            <span>{translateTerm(selectedLanguage, 'Top Level User')}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => void loadWorldLeaderboard()}
                            disabled={leaderboardLoading}
                            aria-label="Refresh world rankings"
                            title="Refresh world rankings"
                            className={`p-1.5 rounded-lg border transition-colors cursor-pointer disabled:opacity-50 ${
                              isDark
                                ? 'bg-[#131D33] border-slate-700/80 text-slate-300 hover:text-white hover:border-blue-500/50'
                                : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900 hover:border-slate-300'
                            }`}
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${leaderboardLoading ? 'animate-spin' : ''}`} />
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={`w-12 h-12 rounded-xl border flex items-center justify-center shrink-0 overflow-hidden ${
                                isDark ? 'bg-[#0B1120] border-amber-400/40' : 'bg-white border-amber-300'
                              }`}
                              style={topTier ? { boxShadow: `0 0 18px ${topTier.glowRgba}` } : undefined}
                            >
                              {topTier ? (
                                <AnimatedBadge tier={topTier} variant="strip" active={true} />
                              ) : (
                                <Trophy className="w-6 h-6 text-amber-400" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className={`text-base font-extrabold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                  @{topLeaderboardUser.username}
                                </span>
                                {isTopMe && (
                                  <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-blue-500/20 text-blue-400 border border-blue-500/30 shrink-0">
                                    You
                                  </span>
                                )}
                              </div>
                              <div className={`flex items-center gap-2 text-xs font-semibold mt-0.5 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                                <span>
                                  {topTier ? `${topTier.emoji} ${topTier.name}` : 'Starter (No Rank)'}
                                </span>
                                <span className="opacity-40">•</span>
                                <span>🔥 {topLeaderboardUser.currentStreak}d</span>
                              </div>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <div className={`text-lg font-black tabular-nums ${isDark ? 'text-amber-300' : 'text-amber-600'}`}>
                              {topLeaderboardUser.rankPoints}
                            </div>
                            <div className={`text-[10px] font-bold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                              Rank Pts
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Current User Position Strip */}
                  {selfLeaderboardEntry && currentUserPosition >= 0 && (
                    <div className={`rounded-xl px-3 py-2 border flex items-center justify-between gap-2 text-xs ${
                      isDark ? 'bg-blue-600/15 border-blue-500/35 text-blue-200' : 'bg-blue-50 border-blue-200 text-blue-800'
                    }`}>
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Users className="w-3.5 h-3.5 shrink-0 text-blue-400" />
                        <span className="font-bold shrink-0">#{currentUserPosition + 1}</span>
                        <span className="truncate font-semibold">@{selfLeaderboardEntry.username}</span>
                      </div>
                      <div className="font-bold shrink-0 tabular-nums">
                        {ranking.currentRank ? `${ranking.currentRank.emoji} ${ranking.currentRank.name}` : 'No Rank'} · {ranking.rankPoints} Pts
                      </div>
                    </div>
                  )}

                  {/* World Top Rank People List */}
                  <div className="flex items-center justify-between px-0.5 pt-1">
                    <span className={`text-[11px] font-bold uppercase tracking-wider ${
                      isDark ? 'text-slate-400' : 'text-slate-500'
                    }`}>
                      {translateTerm(selectedLanguage, 'World Top Ranked People')}
                    </span>
                    <span className={`text-[10px] font-semibold ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                      Sorted by Rank &amp; Points
                    </span>
                  </div>

                  {leaderboardLoading && sortedWorldLeaderboard.length === 0 ? (
                    <div className={`rounded-xl border p-6 text-center text-xs font-medium ${
                      isDark ? 'bg-[#0B1120] border-blue-900/30 text-slate-400' : 'bg-slate-50 border-slate-200 text-slate-500'
                    }`}>
                      Loading world rankings...
                    </div>
                  ) : sortedWorldLeaderboard.length === 0 ? (
                    <div className={`rounded-xl border p-6 text-center text-xs font-medium ${
                      isDark ? 'bg-[#0B1120] border-blue-900/30 text-slate-400' : 'bg-slate-50 border-slate-200 text-slate-500'
                    }`}>
                      No ranked users found yet.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {sortedWorldLeaderboard.map((entry, idx) => {
                        const pos = idx + 1;
                        const entryTier =
                          RANK_TIERS.find((t) => t.id === entry.currentRank) ||
                          getRankForStreak(entry.rankPoints);
                        const isMe = Boolean(currentUid && entry.uid === currentUid);
                        const medalClass =
                          pos === 1
                            ? 'bg-amber-500/20 text-amber-400 border-amber-400/40'
                            : pos === 2
                            ? 'bg-slate-300/20 text-slate-300 border-slate-400/40'
                            : pos === 3
                            ? 'bg-orange-500/20 text-orange-400 border-orange-400/40'
                            : isDark
                            ? 'bg-[#131D33] text-slate-400 border-slate-700/70'
                            : 'bg-white text-slate-500 border-slate-200';

                        return (
                          <div
                            key={entry.uid}
                            className={`w-full p-2.5 sm:p-3 rounded-xl border flex items-center justify-between gap-2.5 transition-all ${
                              isMe
                                ? isDark
                                  ? 'bg-blue-600/20 border-blue-500/50'
                                  : 'bg-blue-50 border-blue-300'
                                : isDark
                                ? 'bg-[#0B1120]/80 border-blue-900/25'
                                : 'bg-slate-50 border-slate-200'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <div className={`w-7 h-7 rounded-lg border text-xs font-black flex items-center justify-center shrink-0 tabular-nums ${medalClass}`}>
                                #{pos}
                              </div>
                              <div
                                className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 overflow-hidden ${
                                  isDark ? 'bg-[#131D33] border-blue-900/40' : 'bg-white border-slate-200'
                                }`}
                                style={entryTier ? { boxShadow: `0 0 10px ${entryTier.glowRgba}` } : undefined}
                              >
                                {entryTier ? (
                                  <AnimatedBadge tier={entryTier} variant="strip" active={true} />
                                ) : (
                                  <span className={`text-xs font-extrabold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                    {entry.username.slice(0, 2).toUpperCase()}
                                  </span>
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <span className={`text-sm font-bold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                                    @{entry.username}
                                  </span>
                                  {isMe && (
                                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-blue-500 text-white shrink-0">
                                      You
                                    </span>
                                  )}
                                </div>
                                <div className={`flex items-center gap-1.5 text-[11px] font-medium mt-0.5 truncate ${
                                  isDark ? 'text-slate-400' : 'text-slate-600'
                                }`}>
                                  <span className={entryTier ? (isDark ? 'text-blue-300' : 'text-blue-700') : ''}>
                                    {entryTier ? `${entryTier.emoji} ${entryTier.name}` : 'No Rank'}
                                  </span>
                                  <span>·</span>
                                  <span>🔥 {entry.currentStreak}d</span>
                                </div>
                              </div>
                            </div>

                            <div className="text-right shrink-0">
                              <div className={`text-sm font-extrabold tabular-nums ${isDark ? 'text-blue-300' : 'text-blue-700'}`}>
                                {entry.rankPoints} Pts
                              </div>
                              <div className={`text-[10px] font-medium ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                                Best {entry.longestStreak}d
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {leaderboardSource === 'permission_denied' && (
                    <p className={`text-[11px] text-center pt-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      Showing your live standing. Deploy the updated leaderboard security rules to view all global users.
                    </p>
                  )}
                </div>
              ) : (
                RANK_TIERS.map((tier) => {
                  const isCurrent = ranking.currentRank?.id === tier.id;
                  const isUnlocked = Boolean(ranking.unlockedBadges[tier.id]);
                  const isFocused = selectedBadgeTier?.id === tier.id;
                  return (
                    <div
                      key={tier.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        setSelectedBadgeTier(tier);
                        setDetailBadgeTier(tier);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedBadgeTier(tier);
                          setDetailBadgeTier(tier);
                        }
                      }}
                      className={`w-full p-3 rounded-xl border text-left flex items-center gap-3 transition-all cursor-pointer ${
                        isCurrent
                          ? isDark
                            ? 'bg-blue-600/20 border-blue-500/50'
                            : 'bg-blue-50 border-blue-400'
                          : isFocused
                          ? isDark
                            ? 'bg-[#0B1120] border-blue-500/40'
                            : 'bg-slate-100 border-blue-300'
                          : isDark
                          ? 'bg-[#0B1120]/70 border-blue-900/25 hover:bg-[#0B1120]'
                          : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <div
                        className={`relative w-12 h-12 rounded-xl p-0.5 flex items-center justify-center shrink-0 border overflow-hidden transition-all ${
                          isUnlocked
                            ? isDark
                              ? 'bg-[#0B1120] border-blue-500/40'
                              : 'bg-white border-blue-300'
                            : isDark
                            ? 'bg-[#131D33] border-blue-900/30'
                            : 'bg-white border-slate-200'
                        }`}
                        style={isUnlocked ? { boxShadow: `0 0 14px ${tier.glowRgba}` } : undefined}
                      >
                        <AnimatedBadge tier={tier} variant="strip" active={true} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className={`font-bold text-sm truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                              {tier.name}
                            </span>
                            {isCurrent && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500 text-white shrink-0">
                                Current
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className={`text-[11px] font-semibold ${
                              isDark ? 'text-blue-400' : 'text-blue-600'
                            }`}>
                              {tier.rangeLabel}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedBadgeTier(tier);
                                setDetailBadgeTier(tier);
                              }}
                              title={`View ${tier.name} rank details`}
                              aria-label={`View ${tier.name} rank details`}
                              className={`p-0.5 flex items-center justify-center transition-colors cursor-pointer ${
                                isDark
                                  ? 'text-blue-300 hover:text-white'
                                  : 'text-blue-600 hover:text-blue-700'
                              }`}
                            >
                              <Info className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <p className={`text-xs italic truncate mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                          &ldquo;{tier.motivation}&rdquo;
                        </p>
                        <div className="mt-1 flex items-center gap-1.5 text-[10px] font-bold">
                          {isUnlocked ? (
                            <span className="text-emerald-400">
                              ✓ Rank Permanently Unlocked ({tier.badgeUnlockDay} Pts)
                            </span>
                          ) : (
                            <span className={`inline-flex items-center gap-1 ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                              <Lock className="w-3 h-3" />
                              Unlocks Rank at {tier.badgeUnlockDay} Points
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal 6: Specific Badge Viewer & Details */}
      {detailBadgeTier && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/55 backdrop-blur-md animate-in fade-in duration-150">
          <div className="absolute inset-0" onClick={() => setDetailBadgeTier(null)} />
          <div className={`relative w-full max-w-sm max-h-[90dvh] overflow-y-auto custom-scrollbar rounded-2xl border p-5 shadow-2xl z-10 animate-in zoom-in-95 duration-150 ${
            isDark ? 'bg-[#131D33] border-[#1E2B48] text-white' : 'bg-white border-slate-200 text-slate-900'
          }`}>
            <button
              type="button"
              onClick={() => setDetailBadgeTier(null)}
              aria-label="Close rank details"
              className={`absolute top-3.5 right-3.5 p-1.5 rounded-lg transition-colors cursor-pointer ${
                isDark ? 'text-slate-400 hover:text-white hover:bg-white/10' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <X className="w-4 h-4 stroke-[2.2]" />
            </button>

            <div className="flex flex-col items-center text-center pt-1">
              <div
                onClick={() => {
                  if (onPreviewBadgeAnimation) {
                    onPreviewBadgeAnimation(
                      currentBadgeAnimId,
                      detailBadgeTier,
                      ranking.unlockedBadges[detailBadgeTier.id]
                    );
                  }
                }}
                title={`Play ${detailBadgeTier.name} rank animation`}
                className={`w-32 h-32 sm:w-36 sm:h-36 rounded-3xl border p-0 flex items-center justify-center transition-transform cursor-pointer hover:scale-105 ${
                  isDark ? 'bg-[#0B1120] border-blue-900/40' : 'bg-slate-50 border-slate-200'
                }`}
                style={{ boxShadow: `0 0 32px ${detailBadgeTier.glowRgba}` }}
              >
                <AnimatedBadge tier={detailBadgeTier} variant="showcase" active={true} />
              </div>

              <h4 className={`mt-3.5 text-lg font-extrabold tracking-tight ${
                isDark ? 'text-white' : 'text-slate-900'
              }`}>
                {detailBadgeTier.name} Rank
              </h4>

              <span className={`mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold px-3 py-0.5 rounded-full ${
                ranking.unlockedBadges[detailBadgeTier.id]
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                  : isDark
                  ? 'bg-slate-800 text-slate-300 border border-slate-700'
                  : 'bg-slate-100 text-slate-600 border border-slate-200'
              }`}>
                {ranking.unlockedBadges[detailBadgeTier.id] ? (
                  `✓ Permanently Unlocked (${ranking.unlockedBadges[detailBadgeTier.id]})`
                ) : (
                  <>
                    <Lock className="w-3 h-3" />
                    {`Locked • Unlocks at ${detailBadgeTier.badgeUnlockDay} Pts`}
                  </>
                )}
              </span>

              <p className={`mt-3 text-xs italic leading-relaxed ${
                isDark ? 'text-slate-300' : 'text-slate-600'
              }`}>
                &ldquo;{detailBadgeTier.motivation}&rdquo;
              </p>

              <div className="grid grid-cols-2 gap-2 w-full mt-4 text-left">
                <div className={`rounded-xl p-2.5 border ${
                  isDark ? 'bg-[#0B1120] border-blue-900/30' : 'bg-slate-50 border-slate-200'
                }`}>
                  <div className={`text-[10px] font-bold uppercase tracking-wider ${
                    isDark ? 'text-slate-400' : 'text-slate-500'
                  }`}>
                    Rank Range
                  </div>
                  <div className={`text-xs font-extrabold mt-0.5 ${
                    isDark ? 'text-blue-400' : 'text-blue-600'
                  }`}>
                    {detailBadgeTier.rangeLabel}
                  </div>
                </div>
                <div className={`rounded-xl p-2.5 border ${
                  isDark ? 'bg-[#0B1120] border-blue-900/30' : 'bg-slate-50 border-slate-200'
                }`}>
                  <div className={`text-[10px] font-bold uppercase tracking-wider ${
                    isDark ? 'text-slate-400' : 'text-slate-500'
                  }`}>
                    Unlock Requirement
                  </div>
                  <div className={`text-xs font-extrabold mt-0.5 ${
                    isDark ? 'text-white' : 'text-slate-900'
                  }`}>
                    {detailBadgeTier.badgeUnlockDay} Rank Points
                  </div>
                </div>
              </div>

              <div className={`w-full mt-3 rounded-xl p-3 border text-[11px] leading-relaxed text-left ${
                isDark ? 'bg-[#0B1120]/80 border-blue-900/25 text-slate-300' : 'bg-slate-50 border-slate-200 text-slate-600'
              }`}>
                {ranking.unlockedBadges[detailBadgeTier.id]
                  ? `You achieved the ${detailBadgeTier.name} milestone! This rank remains permanently unlocked in your vault.`
                  : `Earn ${detailBadgeTier.badgeUnlockDay} Rank Points (+1 for completing all starred tasks, +1 for completing 1 or all unstarred tasks, +2 max/day; ${Math.max(0, detailBadgeTier.badgeUnlockDay - ranking.rankPoints)} points remaining) to unlock this rank forever.`}
              </div>

              {onPreviewBadgeAnimation && (
                <button
                  type="button"
                  onClick={() =>
                    onPreviewBadgeAnimation(
                      currentBadgeAnimId,
                      detailBadgeTier,
                      ranking.unlockedBadges[detailBadgeTier.id]
                    )
                  }
                  className="w-full mt-3 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 active:scale-[0.99] text-white text-xs font-bold flex items-center justify-center gap-2 shadow-lg transition-all cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Play Rank Reveal</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

function ProfilePermissionsButton({
  isDark,
  uid,
  onOpen,
}: {
  isDark: boolean;
  uid?: string | null;
  onOpen: () => void;
}) {
  const [perms, setPerms] = useState(() => getDevicePermissions(uid));

  useEffect(() => {
    setPerms(getDevicePermissions(uid));
    const onUpdate = () => setPerms(getDevicePermissions(uid));
    window.addEventListener(APP_PERMISSIONS_EVENT, onUpdate);
    return () => window.removeEventListener(APP_PERMISSIONS_EVENT, onUpdate);
  }, [uid]);

  const grantedCount =
    (perms.autoUpdateAllowed ? 1 : 0) +
    (perms.notificationsGranted ? 1 : 0) +
    (perms.alarmPermissionGranted ? 1 : 0);

  return (
    <button
      type="button"
      onClick={onOpen}
      className={`w-full p-3.5 rounded-2xl flex items-center justify-between transition-all cursor-pointer ${
        isDark
          ? 'bg-[#131D33] hover:bg-[#1A2846] border border-blue-900/30'
          : 'bg-slate-100 hover:bg-slate-200 border border-slate-200'
      }`}
    >
      <div className="flex items-center gap-3">
        <div
          className={`w-9 h-9 rounded-xl flex items-center justify-center border ${
            grantedCount === 3
              ? isDark
                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                : 'bg-emerald-50 border-emerald-200 text-emerald-600'
              : isDark
              ? 'bg-blue-500/15 border-blue-500/30 text-blue-400'
              : 'bg-blue-50 border-blue-200 text-blue-600'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
        </div>
        <span className="text-sm font-semibold">App Permissions</span>
      </div>
      <div
        className={`flex items-center gap-1.5 text-xs font-medium ${
          isDark ? 'text-slate-400' : 'text-slate-600'
        }`}
      >
        <span>{grantedCount === 3 ? 'All Allowed' : `${grantedCount}/3 Allowed`}</span>
        <ChevronRight className="w-4 h-4" />
      </div>
    </button>
  );
}

