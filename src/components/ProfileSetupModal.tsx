import React, { useState, useRef } from 'react';
import { Camera, Check, User, Sparkles } from 'lucide-react';
import { translateTerm } from '../translations';
import { capitalizeNameInput, formatPersonName } from '../utils/name';

interface ProfileSetupModalProps {
  userData?: any;
  language?: string;
  isDark?: boolean;
  onComplete: (data: any) => void;
}

const GENDER_OPTIONS = [
  { id: 'male', label: 'Male' },
  { id: 'female', label: 'Female' },
  { id: 'other', label: 'Other' },
  { id: 'prefer_not', label: 'Prefer not to say' }
];

export function ProfileSetupModal({ userData, language = 'en', isDark = true, onComplete }: ProfileSetupModalProps) {
  // Extract initial first & last name if valid user profile exists
  const initialDisplayName = userData?.displayName || '';
  const nameParts = initialDisplayName.trim().split(' ');
  const initialFirst = formatPersonName(userData?.firstName || (initialDisplayName && initialDisplayName !== 'Rahul K' ? nameParts[0] : '') || '');
  const initialLast = formatPersonName(userData?.lastName || (initialDisplayName && initialDisplayName !== 'Rahul K' ? nameParts.slice(1).join(' ') : '') || '');

  const [firstName, setFirstName] = useState(initialFirst);
  const [lastName, setLastName] = useState(initialLast);
  const [dob, setDob] = useState(userData?.dob || '');
  const [height, setHeight] = useState(userData?.height || '');
  const [heightUnit, setHeightUnit] = useState<'cm' | 'ft'>(userData?.heightUnit || 'cm');
  const [weight, setWeight] = useState(userData?.weight || '');
  const [weightUnit, setWeightUnit] = useState<'kg' | 'lbs'>(userData?.weightUnit || 'kg');
  const [gender, setGender] = useState(userData?.gender || '');

  const [profileImage, setProfileImage] = useState<string | null>(
    localStorage.getItem('user_profile_avatar') || userData?.avatarUrl || userData?.photoURL || null
  );

  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Compute initials dynamically from first and last name
  const getInitials = () => {
    const first = firstName.trim();
    const last = lastName.trim();
    if (first && last) {
      return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
    }
    if (first) {
      return first.slice(0, 2).toUpperCase();
    }
    return null;
  };

  // Dynamic placeholders adapting to gender and unit
  const getHeightPlaceholder = () => {
    if (heightUnit === 'cm') {
      if (gender === 'female') return '162';
      if (gender === 'male') return '175';
      return '170';
    } else {
      if (gender === 'female') return '5.3';
      if (gender === 'male') return '5.9';
      return '5.6';
    }
  };

  const getWeightPlaceholder = () => {
    if (weightUnit === 'kg') {
      if (gender === 'female') return '55';
      if (gender === 'male') return '70';
      return '65';
    } else {
      if (gender === 'female') return '121';
      if (gender === 'male') return '154';
      return '143';
    }
  };

  // Unit conversion helpers
  const handleToggleHeightUnit = (targetUnit: 'cm' | 'ft') => {
    if (targetUnit === heightUnit) return;
    if (height && !isNaN(parseFloat(height))) {
      const val = parseFloat(height);
      if (targetUnit === 'ft') {
        setHeight((val / 30.48).toFixed(1));
      } else {
        setHeight(Math.round(val * 30.48).toString());
      }
    }
    setHeightUnit(targetUnit);
  };

  const handleToggleWeightUnit = (targetUnit: 'kg' | 'lbs') => {
    if (targetUnit === weightUnit) return;
    if (weight && !isNaN(parseFloat(weight))) {
      const val = parseFloat(weight);
      if (targetUnit === 'lbs') {
        setWeight(Math.round(val * 2.20462).toString());
      } else {
        setWeight(Math.round(val / 2.20462).toString());
      }
    }
    setWeightUnit(targetUnit);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64 = reader.result as string;
        setProfileImage(base64);
        try {
          localStorage.setItem('user_profile_avatar', base64);
        } catch (err) {
          console.warn('Storage limit reached for avatar');
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!firstName.trim()) {
      setError(translateTerm(language, 'First name is required'));
      return;
    }
    if (!dob) {
      setError(translateTerm(language, 'Date of birth is required'));
      return;
    }
    if (!gender) {
      setError(translateTerm(language, 'Please select your gender'));
      return;
    }

    setLoading(true);
    setError('');

    try {
      const cleanFirst = formatPersonName(firstName);
      const cleanLast = formatPersonName(lastName);
      const fullDisplayName = cleanLast
        ? `${cleanFirst} ${cleanLast}`
        : cleanFirst;

      const updates: any = {
        firstName: cleanFirst,
        lastName: cleanLast,
        displayName: fullDisplayName,
        dob,
        height: height.trim() || undefined,
        heightUnit,
        weight: weight.trim() || undefined,
        weightUnit,
        gender,
        avatarUrl: profileImage || undefined,
        isProfileCreated: true,
        updatedAt: new Date().toISOString()
      };

      localStorage.setItem('taskmaster_profile_completed', 'true');
      onComplete(updates);
    } catch (err: any) {
      setError(err?.message || translateTerm(language, 'Failed to save profile details'));
      setLoading(false);
    }
  };

  const initials = getInitials();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/35 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto">
      <div className={`relative w-full max-w-lg rounded-2xl border p-5 sm:p-7 shadow-2xl z-10 animate-in zoom-in-95 duration-200 my-auto max-h-[92vh] overflow-y-auto custom-scrollbar ${
        isDark ? 'bg-[#131D33] border-[#1E2B48] text-white' : 'bg-white border-slate-200 text-slate-900'
      }`}>
        
        {/* Header */}
        <div className="text-center mb-6">
          <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-semibold uppercase tracking-wider mb-2 ${
            isDark ? 'bg-blue-500/10 border-blue-500/20 text-blue-400' : 'bg-blue-50 border-blue-200 text-blue-600'
          }`}>
            <Sparkles className="w-3.5 h-3.5" />
            {translateTerm(language, 'Welcome to TaskMaster')}
          </div>
          <h2 className={`text-2xl font-bold tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
            {translateTerm(language, 'Create Your Profile')}
          </h2>
          <p className={`text-xs sm:text-sm mt-1 max-w-xs sm:max-w-sm mx-auto ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            {translateTerm(language, 'Set up your details to get started with tracking habits and workouts.')}
          </p>
          <p className={`text-[11px] mt-1 max-w-xs sm:max-w-sm mx-auto ${isDark ? 'text-blue-300/80' : 'text-blue-600/80'}`}>
            Next: we will show you how to add tasks, reminders, workouts &amp; use every feature.
          </p>
        </div>

        {error && (
          <div className="bg-red-500/10 border border-red-500/30 text-red-400 p-3 rounded-xl text-xs sm:text-sm mb-5 text-center">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          
          {/* Profile Photo / Name Letters */}
          <div className="flex flex-col items-center pb-2">
            <div className="relative mb-2">
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full overflow-hidden border-2 border-blue-500/40 bg-gradient-to-tr from-slate-900 via-slate-800 to-blue-950 shadow-xl flex items-center justify-center text-2xl sm:text-3xl font-black text-white select-none">
                {profileImage ? (
                  <img src={profileImage} alt="Profile" className="w-full h-full object-cover" />
                ) : initials ? (
                  <span>{initials}</span>
                ) : (
                  <User className="w-8 h-8 sm:w-10 sm:h-10 text-slate-400" />
                )}
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={`absolute bottom-0 right-0 w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#2563EB] hover:bg-blue-600 active:scale-95 text-white flex items-center justify-center shadow-lg border-2 cursor-pointer transition-all ${
                  isDark ? 'border-[#131D33]' : 'border-white'
                }`}
                title={translateTerm(language, 'Upload Photo')}
                aria-label={translateTerm(language, 'Upload Photo')}
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleImageUpload}
                accept="image/*"
                className="hidden"
              />
            </div>
            <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              {translateTerm(language, 'Profile Photo (Optional) • Tap camera to upload')}
            </p>
          </div>

          {/* Name Fields: First Name (Required) & Last Name (Optional) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={`text-[11px] font-bold uppercase tracking-wider block mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                {translateTerm(language, 'First Name')} <span className="text-red-400">*</span>
              </label>
              <input
                type="text"
                required
                autoCapitalize="words"
                value={firstName}
                onChange={(e) => {
                  const el = e.currentTarget;
                  const pos = el.selectionStart;
                  setFirstName(capitalizeNameInput(el.value));
                  if (pos !== null) {
                    requestAnimationFrame(() => {
                      if (document.activeElement === el) el.setSelectionRange(pos, pos);
                    });
                  }
                }}
                placeholder={translateTerm(language, 'Enter first name') || 'First Name'}
                className={`w-full border focus:border-blue-500 rounded-xl px-3.5 py-2.5 text-sm outline-none transition-colors ${
                  isDark ? 'bg-[#0B1120] border-slate-700/80 text-white placeholder-slate-500' : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                }`}
              />
            </div>
            <div>
              <label className={`text-[11px] font-bold uppercase tracking-wider block mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                {translateTerm(language, 'Last Name (Optional)')}
              </label>
              <input
                type="text"
                autoCapitalize="words"
                value={lastName}
                onChange={(e) => {
                  const el = e.currentTarget;
                  const pos = el.selectionStart;
                  setLastName(capitalizeNameInput(el.value));
                  if (pos !== null) {
                    requestAnimationFrame(() => {
                      if (document.activeElement === el) el.setSelectionRange(pos, pos);
                    });
                  }
                }}
                placeholder={translateTerm(language, 'Enter last name (optional)') || 'Last Name'}
                className={`w-full border focus:border-blue-500 rounded-xl px-3.5 py-2.5 text-sm outline-none transition-colors ${
                  isDark ? 'bg-[#0B1120] border-slate-700/80 text-white placeholder-slate-500' : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                }`}
              />
            </div>
          </div>

          {/* Date of Birth (Required) */}
          <div>
            <label className={`text-[11px] font-bold uppercase tracking-wider block mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              {translateTerm(language, 'Date of Birth')} <span className="text-red-400">*</span>
            </label>
            <input
              type="date"
              required
              value={dob}
              onChange={(e) => setDob(e.target.value)}
              className={`w-full border focus:border-blue-500 rounded-xl px-3.5 py-2.5 text-sm outline-none font-mono transition-colors ${
                isDark ? 'bg-[#0B1120] border-slate-700/80 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
              }`}
            />
          </div>

          {/* Gender (Required) */}
          <div>
            <label className={`text-[11px] font-bold uppercase tracking-wider block mb-1.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              {translateTerm(language, 'Gender')} <span className="text-red-400">*</span>
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {GENDER_OPTIONS.map((opt) => {
                const isSelected = gender === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setGender(opt.id)}
                    className={`py-2 px-2.5 rounded-xl text-xs font-medium border text-center transition-all cursor-pointer ${
                      isSelected
                        ? isDark
                          ? 'bg-blue-600/30 border-blue-400 text-blue-300 font-semibold ring-1 ring-blue-500/50 shadow-sm'
                          : 'bg-blue-50 border-blue-500 text-blue-700 font-semibold ring-1 ring-blue-500/30 shadow-sm'
                        : isDark
                        ? 'bg-[#0B1120] border-slate-700/80 text-slate-400 hover:text-white hover:border-slate-600'
                        : 'bg-slate-50 border-slate-300 text-slate-600 hover:text-slate-900 hover:border-slate-400'
                    }`}
                  >
                    {translateTerm(language, opt.label)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Height & Weight with Parameter Unit Toggles INSIDE the box */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={`text-[11px] font-bold uppercase tracking-wider block mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                {translateTerm(language, 'Height (Optional)')}
              </label>
              <div className="relative flex items-center">
                <input
                  type="number"
                  min={heightUnit === 'cm' ? '50' : '2.0'}
                  max={heightUnit === 'cm' ? '260' : '8.5'}
                  step={heightUnit === 'cm' ? '1' : '0.1'}
                  value={height}
                  onChange={(e) => setHeight(e.target.value)}
                  placeholder={getHeightPlaceholder()}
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
                      onClick={() => handleToggleHeightUnit('cm')}
                      className={`px-1.5 py-0.5 rounded-md transition-all font-bold cursor-pointer ${
                        heightUnit === 'cm'
                          ? 'bg-blue-600 text-white shadow-sm'
                          : isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      cm
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleHeightUnit('ft')}
                      className={`px-1.5 py-0.5 rounded-md transition-all font-bold cursor-pointer ${
                        heightUnit === 'ft'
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
                {translateTerm(language, 'Weight (Optional)')}
              </label>
              <div className="relative flex items-center">
                <input
                  type="number"
                  min={weightUnit === 'kg' ? '20' : '44'}
                  max={weightUnit === 'kg' ? '300' : '660'}
                  step={weightUnit === 'kg' ? '0.5' : '1'}
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  placeholder={getWeightPlaceholder()}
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
                      onClick={() => handleToggleWeightUnit('kg')}
                      className={`px-1.5 py-0.5 rounded-md transition-all font-bold cursor-pointer ${
                        weightUnit === 'kg'
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      kg
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleWeightUnit('lbs')}
                      className={`px-1.5 py-0.5 rounded-md transition-all font-bold cursor-pointer ${
                        weightUnit === 'lbs'
                          ? 'bg-emerald-600 text-white shadow-sm'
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

          {/* Submit Action */}
          <div className="pt-3">
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 rounded-xl bg-[#2563EB] hover:bg-blue-600 active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all shadow-lg shadow-blue-900/40 disabled:opacity-60 cursor-pointer"
            >
              {loading ? (
                <span>{translateTerm(language, 'Saving...')}</span>
              ) : (
                <>
                  <Check className="w-4 h-4 stroke-[2.5]" />
                  <span>{translateTerm(language, 'Save & Get Started')}</span>
                </>
              )}
            </button>
          </div>

        </form>
      </div>
    </div>
  );
}
