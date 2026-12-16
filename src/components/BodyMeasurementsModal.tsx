import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Ruler, 
  Calendar, 
  Plus, 
  Minus,
  Check, 
  History, 
  TrendingUp, 
  TrendingDown,
  Pencil,
  ChevronRight, 
  Sparkles,
  ArrowLeft
} from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { BodyMeasurementEntry } from '../types';
import { translateTerm } from '../translations';

export interface BodyPartDefinition {
  id: string;
  name: string;
  group: 'Body Stats' | 'Upper Body' | 'Arms' | 'Torso' | 'Lower Body' | 'Custom';
  placeholderIn: number;
  placeholderCm: number;
  metricType?: 'circumference' | 'weight' | 'height';
}

export const DEFAULT_BODY_PARTS: BodyPartDefinition[] = [
  // Core body stats pinned first, followed by body parts in alphabetical order (A to Z)
  { id: 'bodyWeight', name: 'Body Weight', group: 'Body Stats', placeholderIn: 70, placeholderCm: 154, metricType: 'weight' },
  { id: 'height', name: 'Height', group: 'Body Stats', placeholderIn: 5.8, placeholderCm: 175, metricType: 'height' },
  { id: 'bicepsLeft', name: 'Bicep (Left)', group: 'Arms', placeholderIn: 15.0, placeholderCm: 38.1 },
  { id: 'bicepsRight', name: 'Bicep (Right)', group: 'Arms', placeholderIn: 15.0, placeholderCm: 38.1 },
  { id: 'calfLeft', name: 'Calf (Left)', group: 'Lower Body', placeholderIn: 15, placeholderCm: 38.1 },
  { id: 'calfRight', name: 'Calf (Right)', group: 'Lower Body', placeholderIn: 15, placeholderCm: 38.1 },
  { id: 'chest', name: 'Chest', group: 'Upper Body', placeholderIn: 40, placeholderCm: 101.6 },
  { id: 'forearmsLeft', name: 'Forearm (Left)', group: 'Arms', placeholderIn: 12.0, placeholderCm: 30.5 },
  { id: 'forearmsRight', name: 'Forearm (Right)', group: 'Arms', placeholderIn: 12.0, placeholderCm: 30.5 },
  { id: 'shoulders', name: 'Shoulders', group: 'Upper Body', placeholderIn: 46, placeholderCm: 116.8 },
  { id: 'thighLeft', name: 'Thigh (Left)', group: 'Lower Body', placeholderIn: 23, placeholderCm: 58.4 },
  { id: 'thighRight', name: 'Thigh (Right)', group: 'Lower Body', placeholderIn: 23, placeholderCm: 58.4 },
  { id: 'waist', name: 'Waist / Abdomen', group: 'Torso', placeholderIn: 32, placeholderCm: 81.3 },
];

const KG_TO_LBS = 2.20462;
const FT_TO_CM = 30.48;
const roundCanonical = (val: number): number => Math.round(val * 10000) / 10000;
const isSpecialMetricId = (partId: string): boolean => partId === 'bodyWeight' || partId === 'height';

export const INITIAL_DEMO_HISTORY: BodyMeasurementEntry[] = [
  {
    id: 'meas_demo_current',
    date: '2026-11-07',
    unit: 'in',
    measurements: {
      chest: 90,
      bicepsLeft: 15.5,
      thighRight: 23.5,
      bicepsRight: 15.5,
      shoulders: 47,
      waist: 32,
      forearmsLeft: 12.5,
      forearmsRight: 12.5,
      thighLeft: 23.5,
      calfLeft: 15.5,
      calfRight: 15.5
    },
    previousMeasurements: {
      chest: 40,
      bicepsLeft: 15,
      thighRight: 23,
      bicepsRight: 15,
      shoulders: 46,
      waist: 33,
      forearmsLeft: 12,
      forearmsRight: 12,
      thighLeft: 23,
      calfLeft: 15,
      calfRight: 15
    },
    createdAt: '2026-11-07T10:00:00.000Z'
  },
  {
    id: 'meas_demo_prev',
    date: '2026-10-15',
    unit: 'in',
    measurements: {
      chest: 40,
      bicepsLeft: 15,
      thighRight: 23,
      bicepsRight: 15,
      shoulders: 46,
      waist: 33,
      forearmsLeft: 12,
      forearmsRight: 12,
      thighLeft: 23,
      calfLeft: 15,
      calfRight: 15
    },
    createdAt: '2026-10-15T10:00:00.000Z'
  }
];

// Format numbers so that integers keep .00 and decimals keep 2 places (e.g. 21 -> 21.00, 21.65 -> 21.65)
export const formatDisplayValue = (val: number | string | undefined | null): string => {
  if (val === undefined || val === null || val === '') return '';
  const num = typeof val === 'number' ? val : parseFloat(val);
  if (isNaN(num)) return '';
  return num.toFixed(2);
};

const STORAGE_KEY = 'taskmaster_body_measurements';

interface BodyMeasurementsModalProps {
  isOpen: boolean;
  onClose: () => void;
  language?: string;
  isDark?: boolean;
  initialHighlightPart?: string;
  entries?: BodyMeasurementEntry[];
  onSaveEntry?: (entry: BodyMeasurementEntry) => Promise<void> | void;
  onRefreshEntries?: () => Promise<void> | void;
  profileWeight?: string;
  profileWeightUnit?: 'kg' | 'lbs';
  profileHeight?: string;
  profileHeightUnit?: 'cm' | 'ft';
  onSyncProfileMetrics?: (updates: {
    weight?: string;
    weightUnit?: 'kg' | 'lbs';
    height?: string;
    heightUnit?: 'cm' | 'ft';
  }) => void;
}

export function BodyMeasurementsModal({
  isOpen,
  onClose,
  language = 'en',
  isDark = true,
  initialHighlightPart,
  entries,
  onSaveEntry,
  onRefreshEntries,
  profileWeight,
  profileWeightUnit = 'kg',
  profileHeight,
  profileHeightUnit = 'cm',
  onSyncProfileMetrics,
}: BodyMeasurementsModalProps) {
  const isCloudControlled = entries !== undefined || Boolean(onSaveEntry);
  const [activeTab, setActiveTab] = useState<'log' | 'history'>('log');
  const [unit, setUnit] = useState<'in' | 'cm'>('in');
  const [weightUnit, setWeightUnit] = useState<'kg' | 'lbs'>(profileWeightUnit);
  const [heightUnit, setHeightUnit] = useState<'cm' | 'ft'>(profileHeightUnit);
  const [selectedDate, setSelectedDate] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [measurements, setMeasurements] = useState<Record<string, string>>({});
  const [historyList, setHistoryList] = useState<BodyMeasurementEntry[]>([]);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('All');
  const [highlightedPartId, setHighlightedPartId] = useState<string | null>(null);

  // Dedicated Edit & Alter state for individual muscles
  const [editingPart, setEditingPart] = useState<BodyPartDefinition | null>(null);
  const [editValue, setEditValue] = useState<string>('');
  const [editDate, setEditDate] = useState<string>(selectedDate);

  const isDirtyRef = useRef(false);
  const lastLoadedDateRef = useRef<string | null>(null);
  const onRefreshEntriesRef = useRef(onRefreshEntries);
  onRefreshEntriesRef.current = onRefreshEntries;

  // Helpers to convert between canonical storage (bodyWeight: kg, height: cm) and display units
  const toDisplayMetricValue = (partId: string, canonicalVal: number, wUnit = weightUnit, hUnit = heightUnit): number => {
    if (partId === 'bodyWeight') {
      return wUnit === 'lbs' ? canonicalVal * KG_TO_LBS : canonicalVal;
    }
    if (partId === 'height') {
      return hUnit === 'ft' ? canonicalVal / FT_TO_CM : canonicalVal;
    }
    return canonicalVal;
  };

  const toCanonicalMetricValue = (partId: string, displayVal: number, wUnit = weightUnit, hUnit = heightUnit): number => {
    if (partId === 'bodyWeight') {
      return roundCanonical(wUnit === 'lbs' ? displayVal / KG_TO_LBS : displayVal);
    }
    if (partId === 'height') {
      return roundCanonical(hUnit === 'ft' ? displayVal * FT_TO_CM : displayVal);
    }
    return displayVal;
  };

  // Refresh latest measurements from Firebase whenever the modal opens
  useEffect(() => {
    if (!isOpen) return;
    isDirtyRef.current = false;
    lastLoadedDateRef.current = null;
    setValidationError(null);
    setWeightUnit(profileWeightUnit || 'kg');
    setHeightUnit(profileHeightUnit || 'cm');
    void onRefreshEntriesRef.current?.();
  }, [isOpen, profileWeightUnit, profileHeightUnit]);

  // Sync from controlled parent entries when provided, or fallback to localStorage if standalone
  useEffect(() => {
    setValidationError(null);
    if (isCloudControlled) {
      setHistoryList([...(entries || [])].sort((a, b) => b.date.localeCompare(a.date)));
      return;
    }
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed: BodyMeasurementEntry[] = JSON.parse(saved);
        if (parsed && parsed.length > 0) {
          setHistoryList(parsed.sort((a, b) => b.date.localeCompare(a.date)));
          return;
        }
      }
      setHistoryList(INITIAL_DEMO_HISTORY);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_DEMO_HISTORY));
    } catch (e) {
      console.error('Failed to load body measurements', e);
      setHistoryList(INITIAL_DEMO_HISTORY);
    }
  }, [isOpen, isCloudControlled, entries]);

  // Populate the form for selectedDate without clobbering unsaved edits during background syncs
  useEffect(() => {
    if (!isOpen) return;
    const dateChanged = lastLoadedDateRef.current !== selectedDate;
    if (!dateChanged && isDirtyRef.current) {
      return;
    }
    lastLoadedDateRef.current = selectedDate;

    const existingEntry = historyList.find(entry => entry.date === selectedDate);
    const convertedValues: Record<string, string> = {};

    if (existingEntry) {
      Object.entries(existingEntry.measurements).forEach(([key, val]) => {
        if (val !== undefined && val !== null) {
          const num = typeof val === 'number' ? val : parseFloat(val);
          if (!isNaN(num)) {
            const displayNum = toDisplayMetricValue(key, num, weightUnit, heightUnit);
            convertedValues[key] = displayNum.toFixed(2);
          } else {
            convertedValues[key] = String(val);
          }
        }
      });
      setUnit(existingEntry.unit || 'in');
    }

    // Fallback: if Body Weight or Height is not in this entry and not yet recorded, prefill from Profile
    if (!convertedValues.bodyWeight && profileWeight) {
      const parsedProfileWeight = parseFloat(profileWeight);
      if (!isNaN(parsedProfileWeight) && parsedProfileWeight > 0) {
        const canonicalKg =
          profileWeightUnit === 'lbs' ? parsedProfileWeight / KG_TO_LBS : parsedProfileWeight;
        convertedValues.bodyWeight = toDisplayMetricValue('bodyWeight', canonicalKg, weightUnit, heightUnit).toFixed(2);
      }
    }
    if (!convertedValues.height && profileHeight) {
      const parsedProfileHeight = parseFloat(profileHeight);
      if (!isNaN(parsedProfileHeight) && parsedProfileHeight > 0) {
        const canonicalCm =
          profileHeightUnit === 'ft' ? parsedProfileHeight * FT_TO_CM : parsedProfileHeight;
        convertedValues.height = toDisplayMetricValue('height', canonicalCm, weightUnit, heightUnit).toFixed(2);
      }
    }

    setMeasurements(convertedValues);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, selectedDate, historyList, profileWeight, profileWeightUnit, profileHeight, profileHeightUnit]);

  // Default body parts list
  const allParts: BodyPartDefinition[] = DEFAULT_BODY_PARTS;

  // If initialHighlightPart passed, filter or scroll to it
  useEffect(() => {
    if (initialHighlightPart) {
      const normalized = initialHighlightPart.toLowerCase();
      if (normalized.includes('weight') || normalized.includes('height')) setSelectedCategoryFilter('Body Stats');
      else if (normalized.includes('chest')) setSelectedCategoryFilter('Upper Body');
      else if (normalized.includes('bicep') || normalized.includes('forearm')) setSelectedCategoryFilter('Arms');
      else if (normalized.includes('abdomen') || normalized.includes('core')) setSelectedCategoryFilter('Torso');
      else if (normalized.includes('leg') || normalized.includes('calf') || normalized.includes('thigh')) setSelectedCategoryFilter('Lower Body');
    }
  }, [initialHighlightPart]);

  // Get previous entry before selected date to compute differences/deltas
  const previousEntry = useMemo(() => {
    const olderEntries = historyList
      .filter(e => e.date < selectedDate)
      .sort((a, b) => b.date.localeCompare(a.date));
    return olderEntries[0] || null;
  }, [historyList, selectedDate]);

  // Handle value change for a part
  const handleValueChange = (partId: string, val: string) => {
    isDirtyRef.current = true;
    setMeasurements(prev => ({
      ...prev,
      [partId]: val
    }));
  };

  // On blur: format with two decimals. If value is integer, keep .00 (e.g. 21 -> 21.00, 21.65 -> 21.65)
  const handleBlurFormat = (partId: string) => {
    const val = measurements[partId];
    if (!val || val.trim() === '') return;
    const num = parseFloat(val);
    if (!isNaN(num) && num > 0) {
      handleValueChange(partId, num.toFixed(2));
    }
  };

  // Unit switch with seamless conversion and .00 formatting (circumference parts only; weight & height use independent units)
  const handleUnitSwitch = (newUnit: 'in' | 'cm') => {
    if (newUnit === unit) return;
    isDirtyRef.current = true;
    setUnit(newUnit);
    setMeasurements(prev => {
      const next: Record<string, string> = {};
      Object.entries(prev).forEach(([k, v]) => {
        if (isSpecialMetricId(k)) {
          next[k] = v;
          return;
        }
        const num = parseFloat(v);
        if (!isNaN(num) && num > 0) {
          next[k] = (newUnit === 'cm' ? num * 2.54 : num / 2.54).toFixed(2);
        } else {
          next[k] = v;
        }
      });
      return next;
    });
  };

  // Independent unit switchers for Body Weight (kg <-> lbs) and Height (cm <-> ft)
  const handleWeightUnitSwitch = (targetUnit: 'kg' | 'lbs') => {
    if (targetUnit === weightUnit) return;
    isDirtyRef.current = true;
    setWeightUnit(targetUnit);
    setMeasurements(prev => {
      const raw = prev.bodyWeight;
      if (!raw) return prev;
      const num = parseFloat(raw);
      if (isNaN(num) || num <= 0) return prev;
      const converted = targetUnit === 'lbs' ? num * KG_TO_LBS : num / KG_TO_LBS;
      return { ...prev, bodyWeight: converted.toFixed(2) };
    });
    if (editingPart?.id === 'bodyWeight') {
      const cur = parseFloat(editValue);
      if (!isNaN(cur) && cur > 0) {
        const converted = targetUnit === 'lbs' ? cur * KG_TO_LBS : cur / KG_TO_LBS;
        setEditValue(converted.toFixed(2));
      }
    }
  };

  const handleHeightUnitSwitch = (targetUnit: 'cm' | 'ft') => {
    if (targetUnit === heightUnit) return;
    isDirtyRef.current = true;
    setHeightUnit(targetUnit);
    setMeasurements(prev => {
      const raw = prev.height;
      if (!raw) return prev;
      const num = parseFloat(raw);
      if (isNaN(num) || num <= 0) return prev;
      const converted = targetUnit === 'ft' ? num / FT_TO_CM : num * FT_TO_CM;
      return { ...prev, height: converted.toFixed(2) };
    });
    if (editingPart?.id === 'height') {
      const cur = parseFloat(editValue);
      if (!isNaN(cur) && cur > 0) {
        const converted = targetUnit === 'ft' ? cur / FT_TO_CM : cur * FT_TO_CM;
        setEditValue(converted.toFixed(2));
      }
    }
  };

  // Copy from previous entry
  const handleFillFromPrevious = () => {
    if (!previousEntry) return;
    isDirtyRef.current = true;
    const filled: Record<string, string> = {};
    Object.entries(previousEntry.measurements).forEach(([k, v]) => {
      const num = typeof v === 'number' ? v : parseFloat(v);
      if (!isNaN(num)) {
        filled[k] = toDisplayMetricValue(k, num, weightUnit, heightUnit).toFixed(2);
      } else {
        filled[k] = String(v);
      }
    });
    setMeasurements(filled);
    setUnit(previousEntry.unit);
  };

  // Save current measurements
  const handleSave = async () => {
    if (isSaving) return;

    const numericMeasurements: Record<string, number> = {};
    Object.entries(measurements).forEach(([k, v]) => {
      const parsed = parseFloat(v);
      if (!isNaN(parsed) && parsed > 0) {
        numericMeasurements[k] = toCanonicalMetricValue(k, parsed, weightUnit, heightUnit);
      }
    });

    if (Object.keys(numericMeasurements).length === 0) {
      setValidationError(translateTerm(language, 'Please enter at least one body part size.'));
      return;
    }
    setValidationError(null);

    // Existing entry on selectedDate (if any)
    const existingEntry = historyList.find(e => e.date === selectedDate);

    // Compute previous measurements for each part:
    // When a user modifies a size, the previous value in history becomes what was previously the measurement!
    const newPreviousMeasurements: Record<string, number> = {
      ...(existingEntry?.previousMeasurements || {})
    };
    if (existingEntry && existingEntry.unit && existingEntry.unit !== unit) {
      Object.entries(newPreviousMeasurements).forEach(([partKey, val]) => {
        if (isSpecialMetricId(partKey)) return;
        const converted = unit === 'cm' ? val * 2.54 : val / 2.54;
        newPreviousMeasurements[partKey] = Math.round(converted * 100) / 100;
      });
    }

    Object.entries(numericMeasurements).forEach(([partId, newNum]) => {
      // 1. Check if the existing entry for selectedDate had an existing measurement for this part
      if (existingEntry && existingEntry.measurements && existingEntry.measurements[partId] !== undefined) {
        const oldNum = existingEntry.measurements[partId];
        // If the value changed, the former value becomes the new previous value!
        if (Math.abs(oldNum - newNum) > 0.001) {
          let convertedOld = oldNum;
          if (!isSpecialMetricId(partId) && existingEntry.unit !== unit) {
            convertedOld = unit === 'cm' ? oldNum * 2.54 : oldNum / 2.54;
          }
          newPreviousMeasurements[partId] = isSpecialMetricId(partId)
            ? roundCanonical(convertedOld)
            : Math.round(convertedOld * 100) / 100;
        }
      } else {
        // 2. If no existing measurement on this date, find the latest recorded value across history before this date:
        const priorEntries = historyList
          .filter(e => e.date !== selectedDate && e.measurements && e.measurements[partId] !== undefined)
          .sort((a, b) => b.date.localeCompare(a.date));

        if (priorEntries.length > 0) {
          const latestPrior = priorEntries[0];
          let priorNum = latestPrior.measurements[partId];
          if (!isSpecialMetricId(partId) && latestPrior.unit !== unit) {
            priorNum = unit === 'cm' ? priorNum * 2.54 : priorNum / 2.54;
          }
          newPreviousMeasurements[partId] = isSpecialMetricId(partId)
            ? roundCanonical(priorNum)
            : Math.round(priorNum * 100) / 100;
        }
      }
    });

    const newEntry: BodyMeasurementEntry = {
      id: existingEntry ? existingEntry.id : selectedDate,
      date: selectedDate,
      unit,
      measurements: numericMeasurements,
      previousMeasurements: newPreviousMeasurements,
      createdAt: existingEntry ? existingEntry.createdAt : new Date().toISOString()
    };

    const filtered = historyList.filter(e => e.date !== selectedDate);
    const updatedList = [newEntry, ...filtered].sort((a, b) => b.date.localeCompare(a.date));

    setIsSaving(true);
    try {
      if (onSaveEntry) {
        await onSaveEntry(newEntry);
      } else if (!isCloudControlled) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updatedList));
      }

      // Sync updated Body Weight / Height back to Profile if saving latest/today metrics
      const latestDate = updatedList[0]?.date || selectedDate;
      if (onSyncProfileMetrics && selectedDate >= latestDate) {
        const profilePayload: {
          weight?: string;
          weightUnit?: 'kg' | 'lbs';
          height?: string;
          heightUnit?: 'cm' | 'ft';
        } = {};
        if (measurements.bodyWeight && parseFloat(measurements.bodyWeight) > 0) {
          profilePayload.weight = parseFloat(measurements.bodyWeight).toString();
          profilePayload.weightUnit = weightUnit;
        }
        if (measurements.height && parseFloat(measurements.height) > 0) {
          profilePayload.height = parseFloat(measurements.height).toString();
          profilePayload.heightUnit = heightUnit;
        }
        if (Object.keys(profilePayload).length > 0) {
          onSyncProfileMetrics(profilePayload);
        }
      }

      isDirtyRef.current = false;
      setHistoryList(updatedList);
      setSavedSuccess(true);
      setTimeout(() => {
        setSavedSuccess(false);
        onClose();
      }, 450);
    } catch (err) {
      setValidationError(
        err instanceof Error
          ? err.message
          : translateTerm(language, 'Failed to save measurements. Please try again.')
      );
    } finally {
      setIsSaving(false);
    }
  };

  // Switch to log tab and focus on this body part for editing
  const handleEditPart = (partId: string, dateStr: string) => {
    if (dateStr && dateStr !== '—') {
      isDirtyRef.current = false;
      setSelectedDate(dateStr);
    }
    setSelectedCategoryFilter('All');
    setHighlightedPartId(partId);
    setActiveTab('log');
  };

  // Step alter directly on card in Record Sizes tab
  const handleCardQuickStep = (partId: string, step: number) => {
    const currentStr = measurements[partId] || '';
    const num = parseFloat(currentStr);
    let base = num;
    if (isNaN(num) || num <= 0) {
      const partDef = allParts.find(p => p.id === partId);
      const prevVal = previousEntry?.measurements?.[partId];
      if (prevVal !== undefined && prevVal > 0) {
        base = toDisplayMetricValue(partId, prevVal, weightUnit, heightUnit);
      } else if (partId === 'bodyWeight') {
        base = weightUnit === 'lbs' ? 154 : 70;
      } else if (partId === 'height') {
        base = heightUnit === 'ft' ? 5.8 : 175;
      } else if (partDef) {
        const ph = unit === 'cm' ? partDef.placeholderCm : partDef.placeholderIn;
        base = ph || 20;
      } else {
        base = 20;
      }
    }
    const next = Math.max(0, Math.round((base + step) * 100) / 100);
    handleValueChange(partId, next.toFixed(2));
  };

  // Open dedicated modal to edit & alter a muscle size or body stat
  const handleOpenEditModal = (part: BodyPartDefinition, dateOverride?: string) => {
    setEditingPart(part);
    const targetDate = (dateOverride && dateOverride !== '—') ? dateOverride : selectedDate;
    setEditDate(targetDate);

    // Look for value on targetDate
    const existingEntry = historyList.find(e => e.date === targetDate);
    if (existingEntry && existingEntry.measurements && existingEntry.measurements[part.id] !== undefined) {
      const displayVal = toDisplayMetricValue(part.id, existingEntry.measurements[part.id], weightUnit, heightUnit);
      setEditValue(displayVal.toFixed(2));
    } else if (measurements[part.id]) {
      setEditValue(measurements[part.id]);
    } else {
      // Latest recorded value
      const latestWithPart = historyList
        .filter(e => e.measurements && e.measurements[part.id] !== undefined)
        .sort((a, b) => b.date.localeCompare(a.date))[0];
      if (latestWithPart) {
        const displayVal = toDisplayMetricValue(part.id, latestWithPart.measurements[part.id], weightUnit, heightUnit);
        setEditValue(displayVal.toFixed(2));
      } else if (part.id === 'bodyWeight') {
        setEditValue(weightUnit === 'lbs' ? '154.00' : '70.00');
      } else if (part.id === 'height') {
        setEditValue(heightUnit === 'ft' ? '5.80' : '175.00');
      } else {
        const defaultVal = unit === 'cm' ? part.placeholderCm : part.placeholderIn;
        setEditValue(defaultVal ? defaultVal.toFixed(2) : '20.00');
      }
    }
  };

  // Quick alter in the edit modal (+/- delta)
  const handleQuickAlterInModal = (delta: number) => {
    const current = parseFloat(editValue);
    const base = !isNaN(current) && current > 0 ? current : 0;
    const next = Math.max(0, Math.round((base + delta) * 100) / 100);
    setEditValue(next.toFixed(2));
  };

  // Switch unit directly in edit modal, seamlessly converting the active edit value
  const handleToggleEditUnit = (targetUnit?: 'in' | 'cm') => {
    if (editingPart?.id === 'bodyWeight') {
      const nextWeightUnit: 'kg' | 'lbs' = weightUnit === 'kg' ? 'lbs' : 'kg';
      handleWeightUnitSwitch(nextWeightUnit);
      return;
    }
    if (editingPart?.id === 'height') {
      const nextHeightUnit: 'cm' | 'ft' = heightUnit === 'cm' ? 'ft' : 'cm';
      handleHeightUnitSwitch(nextHeightUnit);
      return;
    }

    const nextUnit = targetUnit || (unit === 'in' ? 'cm' : 'in');
    if (nextUnit === unit) return;

    const currentNum = parseFloat(editValue);
    if (!isNaN(currentNum) && currentNum > 0) {
      const converted = nextUnit === 'cm' ? currentNum * 2.54 : currentNum / 2.54;
      setEditValue(converted.toFixed(2));
    }
    handleUnitSwitch(nextUnit);
  };

  // Save changes from Edit Modal
  const handleSaveEditedSize = async () => {
    if (!editingPart || isSaving) return;
    const parsed = parseFloat(editValue);
    if (isNaN(parsed) || parsed <= 0) {
      setValidationError(translateTerm(language, 'Please enter a valid size greater than 0.'));
      return;
    }
    setValidationError(null);

    const displayVal = Math.round(parsed * 100) / 100;
    const numericVal = toCanonicalMetricValue(editingPart.id, displayVal, weightUnit, heightUnit);

    // Existing entry on editDate
    const existingEntry = historyList.find(e => e.date === editDate);
    const updatedMeasurements: Record<string, number> = { ...(existingEntry?.measurements || {}) };
    const newPreviousMeasurements: Record<string, number> = {
      ...(existingEntry?.previousMeasurements || {})
    };

    // Keep all untouched circumference parts consistent with the selected unit
    if (existingEntry && existingEntry.unit && existingEntry.unit !== unit) {
      Object.entries(updatedMeasurements).forEach(([k, v]) => {
        if (isSpecialMetricId(k)) return;
        const converted = unit === 'cm' ? v * 2.54 : v / 2.54;
        updatedMeasurements[k] = Math.round(converted * 100) / 100;
      });
      Object.entries(newPreviousMeasurements).forEach(([k, v]) => {
        if (isSpecialMetricId(k)) return;
        const converted = unit === 'cm' ? v * 2.54 : v / 2.54;
        newPreviousMeasurements[k] = Math.round(converted * 100) / 100;
      });
    }

    const oldVal = updatedMeasurements[editingPart.id];
    updatedMeasurements[editingPart.id] = numericVal;

    if (oldVal !== undefined && Math.abs(oldVal - numericVal) > 0.001) {
      newPreviousMeasurements[editingPart.id] = oldVal;
    } else if (newPreviousMeasurements[editingPart.id] === undefined) {
      const prior = historyList
        .filter(e => e.date < editDate && e.measurements && e.measurements[editingPart.id] !== undefined)
        .sort((a, b) => b.date.localeCompare(a.date))[0];
      if (prior) {
        let priorNum = prior.measurements[editingPart.id];
        if (!isSpecialMetricId(editingPart.id) && prior.unit && prior.unit !== unit) {
          priorNum = unit === 'cm' ? priorNum * 2.54 : priorNum / 2.54;
        }
        newPreviousMeasurements[editingPart.id] = isSpecialMetricId(editingPart.id)
          ? roundCanonical(priorNum)
          : Math.round(priorNum * 100) / 100;
      }
    }

    const updatedEntry: BodyMeasurementEntry = {
      id: existingEntry ? existingEntry.id : editDate,
      date: editDate,
      unit,
      measurements: updatedMeasurements,
      previousMeasurements: newPreviousMeasurements,
      createdAt: existingEntry ? existingEntry.createdAt : new Date().toISOString()
    };

    const remaining = historyList.filter(e => e.date !== editDate);
    const nextList = [updatedEntry, ...remaining].sort((a, b) => b.date.localeCompare(a.date));

    setIsSaving(true);
    try {
      if (onSaveEntry) {
        await onSaveEntry(updatedEntry);
      } else if (!isCloudControlled) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(nextList));
      }

      const latestDate = nextList[0]?.date || editDate;
      if (onSyncProfileMetrics && editDate >= latestDate && isSpecialMetricId(editingPart.id)) {
        if (editingPart.id === 'bodyWeight') {
          onSyncProfileMetrics({ weight: displayVal.toString(), weightUnit });
        } else if (editingPart.id === 'height') {
          onSyncProfileMetrics({ height: displayVal.toString(), heightUnit });
        }
      }

      if (editDate === selectedDate) {
        isDirtyRef.current = false;
        setMeasurements(prev => ({
          ...prev,
          [editingPart.id]: displayVal.toFixed(2)
        }));
      }
      setHistoryList(nextList);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 2200);
      setEditingPart(null);
    } catch (err) {
      setValidationError(
        err instanceof Error
          ? err.message
          : translateTerm(language, 'Failed to save measurements. Please try again.')
      );
    } finally {
      setIsSaving(false);
    }
  };

  // History comparison cards
  const partHistoryCards = useMemo(() => {
    const sorted = [...historyList].sort((a, b) => b.date.localeCompare(a.date));

    return allParts
      .map(part => {
        const entriesWithPart = sorted.filter(
          e => e.measurements && e.measurements[part.id] !== undefined
        );

        if (entriesWithPart.length === 0) {
          return null;
        }

        const latest = entriesWithPart[0];
        const prev = entriesWithPart.length > 1 ? entriesWithPart[1] : null;

        const isWeight = part.id === 'bodyWeight';
        const isHeight = part.id === 'height';

        const currVal = toDisplayMetricValue(part.id, latest.measurements[part.id], weightUnit, heightUnit);
        const currUnit = latest.unit || 'in';
        const unitLabel = isWeight
          ? weightUnit
          : isHeight
          ? heightUnit
          : currUnit === 'in'
          ? 'inches'
          : 'cm';

        const formatNum = (n: number) => {
          return Number.isInteger(n) ? n.toString() : parseFloat(n.toFixed(2)).toString();
        };

        const currFormatted = `${formatNum(currVal)} ${unitLabel}`;

        // Determine previous value: check latest.previousMeasurements first, then fallback to prior entry
        let prevVal: number | undefined;
        let prevUnit = currUnit;

        if (latest.previousMeasurements && latest.previousMeasurements[part.id] !== undefined) {
          prevVal = toDisplayMetricValue(part.id, latest.previousMeasurements[part.id], weightUnit, heightUnit);
          prevUnit = latest.unit || 'in';
        } else if (prev && prev.measurements && prev.measurements[part.id] !== undefined) {
          prevVal = toDisplayMetricValue(part.id, prev.measurements[part.id], weightUnit, heightUnit);
          prevUnit = prev.unit || 'in';
        }

        let prevFormatted = '—';
        let diffElement: React.ReactNode = <span className="text-slate-500 font-bold">—</span>;

        if (prevVal !== undefined) {
          if (!isWeight && !isHeight && prevUnit !== currUnit) {
            prevVal = currUnit === 'cm' ? prevVal * 2.54 : prevVal / 2.54;
          }
          prevFormatted = `${formatNum(prevVal)} ${unitLabel}`;

          const diff = Math.round((currVal - prevVal) * 100) / 100;
          if (diff > 0) {
            diffElement = (
              <span className={`font-bold flex items-center justify-center gap-1 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>
                <TrendingUp className="w-3.5 h-3.5 stroke-[2.5]" />
                +{formatNum(diff)} {unitLabel}
              </span>
            );
          } else if (diff < 0) {
            diffElement = (
              <span className={`font-bold flex items-center justify-center gap-1 ${isDark ? 'text-red-400' : 'text-red-600'}`}>
                <TrendingDown className="w-3.5 h-3.5 stroke-[2.5]" />
                {formatNum(diff)} {unitLabel}
              </span>
            );
          } else {
            diffElement = (
              <span className={`font-bold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                0 {unitLabel}
              </span>
            );
          }
        } else {
          prevFormatted = '—';
          diffElement = (
            <span className={`font-semibold text-xs ${isDark ? 'text-blue-300/70' : 'text-blue-600'}`}>
              {translateTerm(language, 'First log')}
            </span>
          );
        }

        return {
          id: part.id,
          name: part.name,
          currFormatted,
          prevFormatted,
          diffElement,
          date: latest.date,
          entryId: latest.id
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historyList, allParts, language, isDark, weightUnit, heightUnit]);

  if (!isOpen) return null;

  // Keep Body Stats (Body Weight & Height) at the top, followed by body parts A-Z
  const filteredParts = allParts
    .filter(part => {
      if (selectedCategoryFilter === 'All') return true;
      return part.group === selectedCategoryFilter;
    })
    .sort((a, b) => {
      const aStat = a.group === 'Body Stats' ? 0 : 1;
      const bStat = b.group === 'Body Stats' ? 0 : 1;
      if (aStat !== bStat) return aStat - bStat;
      return a.name.localeCompare(b.name);
    });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/50 backdrop-blur-md animate-in fade-in duration-200">
      <div 
        className={`w-full max-w-2xl max-h-[92dvh] flex flex-col rounded-3xl border shadow-2xl overflow-hidden ${
          isDark
            ? 'bg-[#0B1120] border-blue-900/50 shadow-blue-950/40 text-white'
            : 'bg-white border-slate-200 shadow-slate-900/15 text-slate-900'
        }`}
        onClick={e => e.stopPropagation()}
      >
        {/* Modal Header with Back Arrow (<--) & Save Action */}
        <div className={`px-4 py-3.5 sm:px-6 sm:py-4 border-b flex items-center justify-between gap-3 shrink-0 ${
          isDark ? 'border-blue-900/40 bg-[#0D1527]' : 'border-slate-200 bg-slate-50'
        }`}>
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className={`w-9 h-9 sm:w-10 sm:h-10 rounded-2xl border flex items-center justify-center shrink-0 shadow-inner transition-all cursor-pointer active:scale-95 ${
                isDark
                  ? 'bg-blue-500/15 hover:bg-blue-500/30 border-blue-500/40 text-blue-300 hover:text-white'
                  : 'bg-blue-50 hover:bg-blue-100 border-blue-200 text-blue-600 hover:text-blue-700'
              }`}
              title={translateTerm(language, 'Back')}
              aria-label={translateTerm(language, 'Back')}
            >
              <ArrowLeft className="w-5 h-5 stroke-[2.5]" />
            </button>
            <div>
              <h3 className={`text-base sm:text-lg font-bold tracking-tight leading-tight flex items-center gap-2 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                <span>{translateTerm(language, 'Body Part Sizes & Measurements')}</span>
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {savedSuccess && (
              <span className={`inline-flex items-center gap-1.5 text-xs font-bold animate-in fade-in duration-200 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>
                <Check className="w-4 h-4 stroke-[3]" />
                <span className="hidden sm:inline">{translateTerm(language, 'Saved!')}</span>
              </span>
            )}
            {activeTab === 'log' && (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleSave()}
                className="px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 disabled:cursor-not-allowed text-white text-xs font-bold shadow-md shadow-blue-600/30 active:scale-95 transition-all cursor-pointer"
              >
                <span>{isSaving ? translateTerm(language, 'Saving...') : translateTerm(language, 'Save')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Navigation Tabs & Global Controls */}
        <div className={`px-4 py-2.5 sm:px-6 sm:py-3 border-b flex items-center justify-between gap-2 flex-wrap shrink-0 ${
          isDark ? 'bg-[#0E172A] border-blue-900/30' : 'bg-slate-50/70 border-slate-200'
        }`}>
          {/* Tab Switcher */}
          <div className={`flex items-center gap-1.5 p-1 rounded-2xl border ${
            isDark ? 'bg-[#090E1A] border-blue-900/40' : 'bg-slate-200/70 border-slate-300'
          }`}>
            <button
              type="button"
              onClick={() => setActiveTab('log')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'log'
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30'
                  : isDark ? 'text-blue-300/80 hover:text-white hover:bg-white/5' : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
              }`}
            >
              <Ruler className="w-3.5 h-3.5" />
              <span>{translateTerm(language, 'Record Sizes')}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'history'
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30'
                  : isDark ? 'text-blue-300/80 hover:text-white hover:bg-white/5' : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>{translateTerm(language, 'History')} ({historyList.length})</span>
            </button>
          </div>

          {/* Unit Toggle & Date selector (when in log tab) */}
          {activeTab === 'log' && (
            <div className="flex items-center gap-2 flex-wrap">
              {/* Unit Toggle */}
              <div className={`flex items-center p-0.5 rounded-xl border text-xs font-bold ${
                isDark ? 'bg-[#090E1A] border-blue-900/40' : 'bg-slate-200/70 border-slate-300'
              }`}>
                <button
                  type="button"
                  onClick={() => handleUnitSwitch('in')}
                  className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                    unit === 'in' 
                      ? 'bg-blue-500 text-white shadow-sm' 
                      : isDark ? 'text-blue-300/70 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="Inches"
                >
                  {translateTerm(language, 'Inches (in)')}
                </button>
                <button
                  type="button"
                  onClick={() => handleUnitSwitch('cm')}
                  className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                    unit === 'cm' 
                      ? 'bg-blue-500 text-white shadow-sm' 
                      : isDark ? 'text-blue-300/70 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="Centimeters"
                >
                  {translateTerm(language, 'Centimeters (cm)')}
                </button>
              </div>

              {/* Date Input */}
              <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-xs ${
                isDark ? 'bg-[#090E1A] border-blue-900/40 text-blue-200' : 'bg-white border-slate-300 text-slate-700'
              }`}>
                <Calendar className={`w-3.5 h-3.5 shrink-0 ${isDark ? 'text-blue-400' : 'text-blue-600'}`} />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={e => {
                    isDirtyRef.current = false;
                    setSelectedDate(e.target.value);
                  }}
                  className={`bg-transparent text-xs font-semibold focus:outline-none cursor-pointer ${isDark ? 'text-white' : 'text-slate-900'}`}
                />
              </div>
            </div>
          )}
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-6 space-y-4">
          {validationError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-400 px-3.5 py-2 text-xs font-semibold">
              {validationError}
            </div>
          )}
          {activeTab === 'log' ? (
            <>
              {/* Region Filter Bar & Copy Previous helper */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar pb-1">
                  {['All', 'Body Stats', 'Upper Body', 'Arms', 'Torso', 'Lower Body'].map(cat => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategoryFilter(cat)}
                      className={`px-3 py-1 rounded-xl text-xs font-semibold whitespace-nowrap transition-all border cursor-pointer ${
                        selectedCategoryFilter === cat
                          ? isDark
                            ? 'bg-blue-500/20 text-blue-200 border-blue-500/50'
                            : 'bg-blue-50 text-blue-700 border-blue-400'
                          : isDark
                          ? 'bg-[#0E172A] text-blue-300/60 border-blue-900/30 hover:text-blue-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200 hover:text-slate-900'
                      }`}
                    >
                      {translateTerm(language, cat)}
                    </button>
                  ))}
                </div>

                {previousEntry && (
                  <button
                    type="button"
                    onClick={handleFillFromPrevious}
                    className={`text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                      isDark ? 'text-blue-400 hover:text-blue-300' : 'text-blue-600 hover:text-blue-700'
                    }`}
                    title={translateTerm(language, 'Fill values from last recorded date')}
                  >
                    <Sparkles className="w-3.5 h-3.5 text-yellow-500" />
                    <span>{translateTerm(language, 'Fill from')} {previousEntry.date}</span>
                  </button>
                )}
              </div>

              {/* Grid of Body Part Inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {filteredParts.map(part => {
                  const currentVal = measurements[part.id] || '';
                  const isHighlighted = highlightedPartId === part.id;
                  const isWeight = part.id === 'bodyWeight';
                  const isHeight = part.id === 'height';
                  const activeUnitLabel = isWeight ? weightUnit : isHeight ? heightUnit : unit;
                  const stepDelta = isWeight
                    ? (weightUnit === 'lbs' ? 1 : 0.5)
                    : isHeight
                    ? (heightUnit === 'ft' ? 0.1 : 1)
                    : 0.5;
                  const placeholderValue = isWeight
                    ? (weightUnit === 'lbs' ? '154.00' : '70.00')
                    : isHeight
                    ? (heightUnit === 'ft' ? '5.80' : '175.00')
                    : (unit === 'cm'
                        ? (part.placeholderCm ? formatDisplayValue(part.placeholderCm) : '21.65')
                        : (part.placeholderIn ? formatDisplayValue(part.placeholderIn) : '21.65'));

                  return (
                    <div
                      key={part.id}
                      className={`p-3.5 rounded-2xl border transition-all flex flex-col justify-between gap-2.5 group shadow-sm ${
                        isDark
                          ? isHighlighted
                            ? 'bg-[#101b33] border-blue-500 ring-2 ring-blue-500/50'
                            : 'bg-[#0D1527] border-blue-900/40 hover:border-blue-700/50'
                          : isHighlighted
                          ? 'bg-blue-50/70 border-blue-500 ring-2 ring-blue-500/30'
                          : 'bg-slate-50 border-slate-200 hover:border-blue-400'
                      }`}
                    >
                      {/* Top Label & Edit Option */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className={`text-xs font-bold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                            {translateTerm(language, part.name)}
                          </span>
                          {isWeight ? (
                            <div className={`inline-flex items-center p-0.5 rounded-md border text-[10px] font-bold shrink-0 ${
                              isDark ? 'bg-[#090E1A] border-blue-900/40' : 'bg-slate-200/80 border-slate-300'
                            }`}>
                              <button
                                type="button"
                                onClick={() => handleWeightUnitSwitch('kg')}
                                className={`px-1.5 py-0.2 rounded transition-all cursor-pointer ${
                                  weightUnit === 'kg'
                                    ? 'bg-emerald-600 text-white'
                                    : isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                kg
                              </button>
                              <button
                                type="button"
                                onClick={() => handleWeightUnitSwitch('lbs')}
                                className={`px-1.5 py-0.2 rounded transition-all cursor-pointer ${
                                  weightUnit === 'lbs'
                                    ? 'bg-emerald-600 text-white'
                                    : isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                lbs
                              </button>
                            </div>
                          ) : isHeight ? (
                            <div className={`inline-flex items-center p-0.5 rounded-md border text-[10px] font-bold shrink-0 ${
                              isDark ? 'bg-[#090E1A] border-blue-900/40' : 'bg-slate-200/80 border-slate-300'
                            }`}>
                              <button
                                type="button"
                                onClick={() => handleHeightUnitSwitch('cm')}
                                className={`px-1.5 py-0.2 rounded transition-all cursor-pointer ${
                                  heightUnit === 'cm'
                                    ? 'bg-blue-600 text-white'
                                    : isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                cm
                              </button>
                              <button
                                type="button"
                                onClick={() => handleHeightUnitSwitch('ft')}
                                className={`px-1.5 py-0.2 rounded transition-all cursor-pointer ${
                                  heightUnit === 'ft'
                                    ? 'bg-blue-600 text-white'
                                    : isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                ft
                              </button>
                            </div>
                          ) : (
                            <span className={`text-[10px] px-1.5 py-0.2 rounded-md font-medium shrink-0 ${
                              isDark ? 'bg-blue-900/40 text-blue-300' : 'bg-blue-100 text-blue-700'
                            }`}>
                              {translateTerm(language, part.group)}
                            </span>
                          )}
                        </div>

                        {/* Edit / Alter Option */}
                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(part)}
                          className={`flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer shrink-0 active:scale-95 ${
                            isDark
                              ? 'bg-blue-500/15 hover:bg-blue-500/30 text-blue-300 hover:text-white border-blue-500/30'
                              : 'bg-blue-50 hover:bg-blue-100 text-blue-700 border-blue-200'
                          }`}
                          title={`${translateTerm(language, 'Edit or alter size for')} ${part.name}`}
                        >
                          <Pencil className={`w-3 h-3 ${isDark ? 'text-blue-400' : 'text-blue-600'}`} />
                          <span>{translateTerm(language, 'Edit')}</span>
                        </button>
                      </div>

                      {/* Single Unified Decimal Input with Alter Steppers */}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleCardQuickStep(part.id, -stepDelta)}
                          className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-all cursor-pointer shrink-0 active:scale-95 ${
                            isDark
                              ? 'bg-[#090E1A] hover:bg-blue-950/60 border-blue-900/50 hover:border-blue-600/60 text-blue-300 hover:text-white'
                              : 'bg-white hover:bg-blue-50 border-slate-300 hover:border-blue-400 text-slate-700 hover:text-blue-700'
                          }`}
                          title={`${translateTerm(language, 'Decrease')} ${stepDelta}`}
                          aria-label={`${translateTerm(language, 'Decrease')} ${stepDelta}`}
                        >
                          <Minus className="w-4 h-4" />
                        </button>

                        <div className="flex-1 relative flex items-center">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={currentVal}
                            placeholder={placeholderValue}
                            onChange={e => handleValueChange(part.id, e.target.value)}
                            onBlur={() => handleBlurFormat(part.id)}
                            className={`w-full h-10 px-2.5 pr-10 rounded-xl border focus:border-blue-500 font-bold text-center text-sm focus:outline-none transition-all ${
                              isDark
                                ? 'bg-[#090E1A] border-blue-900/50 text-white placeholder:text-slate-600'
                                : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400'
                            }`}
                          />
                          <span className={`absolute right-2.5 text-[11px] font-bold pointer-events-none select-none uppercase ${
                            isDark ? 'text-blue-400' : 'text-blue-600'
                          }`}>
                            {activeUnitLabel}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleCardQuickStep(part.id, stepDelta)}
                          className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-all cursor-pointer shrink-0 active:scale-95 ${
                            isDark
                              ? 'bg-[#090E1A] hover:bg-blue-950/60 border-blue-900/50 hover:border-blue-600/60 text-blue-300 hover:text-white'
                              : 'bg-white hover:bg-blue-50 border-slate-300 hover:border-blue-400 text-slate-700 hover:text-blue-700'
                          }`}
                          title={`${translateTerm(language, 'Increase')} ${stepDelta}`}
                          aria-label={`${translateTerm(language, 'Increase')} ${stepDelta}`}
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Bottom Save Action Button */}
              <div className="pt-3 pb-2 flex justify-end">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleSave()}
                  className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-bold shadow-lg shadow-blue-600/30 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Check className="w-4 h-4 stroke-[2.5]" />
                  <span>
                    {isSaving
                      ? translateTerm(language, 'Saving...')
                      : translateTerm(language, 'Save Measurements') || 'Save Measurements'}
                  </span>
                </button>
              </div>
            </>
          ) : (
            /* ================================================================= */
            /* HISTORY TAB: Body Measurement History (Compare Current vs Prev)  */
            /* ================================================================= */
            <div className="space-y-4">
              {/* Header block from screenshot */}
              <div className={`space-y-3 pb-2 border-b ${isDark ? 'border-blue-900/30' : 'border-slate-200'}`}>
                <div className="space-y-1">
                  <h3 className={`text-lg sm:text-xl font-bold tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    {translateTerm(language, 'Body Measurement History')}
                  </h3>
                  <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {translateTerm(language, 'Compare current measurements against previous logs with automatic difference tracking')}
                  </p>
                </div>

                {/* Sub-bar: Legend & + Add Measurement */}
                <div className="flex items-center justify-between gap-3 flex-wrap pt-0.5">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <span className={`flex items-center gap-1.5 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>
                      <TrendingUp className="w-3.5 h-3.5 stroke-[2.5]" />
                      <span>{translateTerm(language, 'Increase')}</span>
                    </span>
                    <span className="text-slate-500">•</span>
                    <span className={`flex items-center gap-1.5 ${isDark ? 'text-red-400' : 'text-red-600'}`}>
                      <TrendingDown className="w-3.5 h-3.5 stroke-[2.5]" />
                      <span>{translateTerm(language, 'Decrease')}</span>
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveTab('log')}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-all shadow-md shadow-blue-600/30 flex items-center gap-1.5 cursor-pointer active:scale-95"
                  >
                    <Plus className="w-4 h-4 stroke-[3]" />
                    <span>{translateTerm(language, 'Add Measurement')}</span>
                  </button>
                </div>
              </div>

              {/* Body part cards */}
              {partHistoryCards.length === 0 ? (
                <div className={`p-8 rounded-3xl border text-center space-y-3 ${
                  isDark ? 'bg-[#0D1527] border-blue-900/30' : 'bg-slate-50 border-slate-200'
                }`}>
                  <Ruler className={`w-10 h-10 mx-auto opacity-60 ${isDark ? 'text-blue-400' : 'text-blue-600'}`} />
                  <p className={`text-sm font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    {translateTerm(language, 'No body measurements recorded yet')}
                  </p>
                  <p className={`text-xs max-w-sm mx-auto ${isDark ? 'text-blue-300/70' : 'text-slate-500'}`}>
                    {translateTerm(language, 'Log your first set of measurements in the "Record Sizes" tab to start tracking changes over time.')}
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('log')}
                    className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-all cursor-pointer shadow-md"
                  >
                    <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                    <span>{translateTerm(language, 'Record First Measurement')}</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-3.5">
                  {partHistoryCards.map(item => (
                    <div
                      key={item.id}
                      className={`p-4 sm:p-5 rounded-2xl border transition-all space-y-3.5 shadow-sm ${
                        isDark ? 'bg-[#0D1527] border-blue-900/40 hover:border-blue-700/50' : 'bg-slate-50 border-slate-200 hover:border-blue-400'
                      }`}
                    >
                      {/* Card Header: Part Name & Edit Pencil */}
                      <div className="flex items-center justify-between">
                        <h4 className={`text-base font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                          {translateTerm(language, item.name)}
                        </h4>
                        <button
                          type="button"
                          onClick={() => {
                            const partDef = allParts.find(p => p.id === item.id);
                            if (partDef) {
                              handleOpenEditModal(partDef, item.date);
                            } else {
                              handleEditPart(item.id, item.date);
                            }
                          }}
                          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                            isDark ? 'text-slate-400 hover:text-white hover:bg-white/5' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70'
                          }`}
                          title={translateTerm(language, 'Edit or alter measurement')}
                        >
                          <Pencil className={`w-4 h-4 ${isDark ? 'text-blue-400' : 'text-blue-600'}`} />
                        </button>
                      </div>

                      {/* Recessed 3-column stats box */}
                      <div className={`p-3.5 sm:p-4 rounded-xl grid grid-cols-3 text-center items-center border ${
                        isDark ? 'bg-[#090E1A] border-blue-900/20' : 'bg-white border-slate-200'
                      }`}>
                        {/* Previous */}
                        <div>
                          <span className={`block text-xs font-medium mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {translateTerm(language, 'Previous')}
                          </span>
                          <span className={`text-sm sm:text-base font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                            {item.prevFormatted}
                          </span>
                        </div>

                        {/* Current */}
                        <div>
                          <span className={`block text-xs font-semibold mb-1 ${isDark ? 'text-blue-400' : 'text-blue-600'}`}>
                            {translateTerm(language, 'Current')}
                          </span>
                          <span className={`text-base sm:text-lg font-black ${isDark ? 'text-white' : 'text-slate-900'}`}>
                            {item.currFormatted}
                          </span>
                        </div>

                        {/* Difference */}
                        <div>
                          <span className={`block text-xs font-medium mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            {translateTerm(language, 'Difference')}
                          </span>
                          <div className="flex items-center justify-center">
                            {item.diffElement}
                          </div>
                        </div>
                      </div>

                      {/* Card Footer: Updated Date */}
                      <div className={`flex items-center justify-between text-xs pt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        <div className="flex items-center gap-1.5">
                          <Calendar className={`w-3.5 h-3.5 ${isDark ? 'text-blue-400' : 'text-blue-600'}`} />
                          <span>
                            {translateTerm(language, 'Updated')}: {item.date}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>


        {/* Dedicated "Edit / Alter Muscle Size" Modal Overlay */}
        {editingPart && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-md animate-in fade-in duration-150 overflow-y-auto">
            <div 
              className={`w-full max-w-md max-h-[90dvh] overflow-y-auto custom-scrollbar my-auto rounded-3xl border shadow-2xl p-4 sm:p-6 space-y-4 sm:space-y-5 ${
                isDark
                  ? 'bg-[#0C1322] border-blue-500/40 shadow-blue-950/60 text-white'
                  : 'bg-white border-slate-200 shadow-slate-900/20 text-slate-900'
              }`}
              onClick={e => e.stopPropagation()}
            >
              {/* Header with <-- Back */}
              <div className={`flex items-center justify-between pb-3 border-b ${isDark ? 'border-blue-900/40' : 'border-slate-200'}`}>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setEditingPart(null)}
                    className={`w-8 h-8 rounded-xl border flex items-center justify-center transition-all cursor-pointer active:scale-95 ${
                      isDark
                        ? 'bg-blue-500/15 hover:bg-blue-500/30 border-blue-500/40 text-blue-300 hover:text-white'
                        : 'bg-blue-50 hover:bg-blue-100 border-blue-200 text-blue-600 hover:text-blue-700'
                    }`}
                    title={translateTerm(language, 'Back')}
                    aria-label={translateTerm(language, 'Back')}
                  >
                    <ArrowLeft className="w-4 h-4 stroke-[2.5]" />
                  </button>
                  <div>
                    <h4 className={`text-base font-bold leading-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
                      {translateTerm(language, 'Edit Size')}: {translateTerm(language, editingPart.name)}
                    </h4>
                    <span className={`text-[11px] font-medium ${isDark ? 'text-blue-400' : 'text-blue-600'}`}>
                      {translateTerm(language, editingPart.group)}
                    </span>
                  </div>
                </div>

                {/* Interactive Unit Switcher */}
                <div className={`flex items-center p-0.5 rounded-xl border text-[11px] font-bold ${
                  isDark ? 'bg-[#090E1A] border-blue-900/40' : 'bg-slate-200/70 border-slate-300'
                }`}>
                  {editingPart.id === 'bodyWeight' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleWeightUnitSwitch('kg')}
                        className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer font-extrabold ${
                          weightUnit === 'kg'
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : isDark ? 'text-blue-300/70 hover:text-white hover:bg-white/5' : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <span>KG</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleWeightUnitSwitch('lbs')}
                        className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer font-extrabold ${
                          weightUnit === 'lbs'
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : isDark ? 'text-blue-300/70 hover:text-white hover:bg-white/5' : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <span>LBS</span>
                      </button>
                    </>
                  ) : editingPart.id === 'height' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleHeightUnitSwitch('cm')}
                        className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer font-extrabold ${
                          heightUnit === 'cm'
                            ? 'bg-blue-600 text-white shadow-sm'
                            : isDark ? 'text-blue-300/70 hover:text-white hover:bg-white/5' : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <span>CM</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleHeightUnitSwitch('ft')}
                        className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer font-extrabold ${
                          heightUnit === 'ft'
                            ? 'bg-blue-600 text-white shadow-sm'
                            : isDark ? 'text-blue-300/70 hover:text-white hover:bg-white/5' : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <span>FT</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => handleToggleEditUnit('in')}
                        className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer font-extrabold ${
                          unit === 'in'
                            ? 'bg-blue-600 text-white shadow-sm'
                            : isDark ? 'text-blue-300/70 hover:text-white hover:bg-white/5' : 'text-slate-600 hover:text-slate-900'
                        }`}
                        title={translateTerm(language, 'Inches (in)')}
                      >
                        <span>IN</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleEditUnit('cm')}
                        className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer font-extrabold ${
                          unit === 'cm'
                            ? 'bg-blue-600 text-white shadow-sm'
                            : isDark ? 'text-blue-300/70 hover:text-white hover:bg-white/5' : 'text-slate-600 hover:text-slate-900'
                        }`}
                        title={translateTerm(language, 'Centimeters (cm)')}
                      >
                        <span>CM</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Date selection for this edit */}
              <div className={`flex items-center justify-between px-3.5 py-2.5 rounded-2xl border text-xs ${
                isDark ? 'bg-[#080E1B] border-blue-900/30' : 'bg-slate-50 border-slate-200'
              }`}>
                <span className={`font-medium flex items-center gap-1.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  <Calendar className={`w-3.5 h-3.5 ${isDark ? 'text-blue-400' : 'text-blue-600'}`} />
                  <span>{translateTerm(language, 'Measurement Date')}</span>
                </span>
                <input
                  type="date"
                  value={editDate}
                  onChange={e => setEditDate(e.target.value)}
                  className={`bg-transparent font-bold text-xs focus:outline-none cursor-pointer ${isDark ? 'text-white' : 'text-slate-900'}`}
                />
              </div>

              {/* Main Size Input */}
              <div className="space-y-2">
                <label className={`text-xs font-semibold block ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                  {translateTerm(language, 'Enter or Alter Size')} (
                  {editingPart.id === 'bodyWeight'
                    ? weightUnit
                    : editingPart.id === 'height'
                    ? heightUnit
                    : unit === 'cm'
                    ? 'cm'
                    : 'inches'}
                  )
                </label>
                <div className="relative flex items-center">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={editValue}
                    onChange={e => setEditValue(e.target.value)}
                    className={`w-full h-12 px-4 pr-16 rounded-2xl border-2 focus:border-blue-400 font-extrabold text-xl text-center focus:outline-none shadow-inner ${
                      isDark ? 'bg-[#080E1B] border-blue-500/50 text-white' : 'bg-slate-50 border-blue-400 text-slate-900'
                    }`}
                    placeholder={
                      editingPart.id === 'bodyWeight'
                        ? weightUnit === 'lbs'
                          ? '154.00'
                          : '70.00'
                        : editingPart.id === 'height'
                        ? heightUnit === 'ft'
                          ? '5.80'
                          : '175.00'
                        : '21.65'
                    }
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => handleToggleEditUnit()}
                    className={`absolute right-3 px-2 py-1 rounded-lg border text-xs font-bold transition-all cursor-pointer uppercase active:scale-95 ${
                      isDark
                        ? 'bg-blue-500/15 hover:bg-blue-500/30 border-blue-500/30 text-blue-300 hover:text-white'
                        : 'bg-blue-50 hover:bg-blue-100 border-blue-200 text-blue-700'
                    }`}
                    title={translateTerm(language, 'Switch unit')}
                  >
                    <span>
                      {editingPart.id === 'bodyWeight'
                        ? weightUnit
                        : editingPart.id === 'height'
                        ? heightUnit
                        : unit}
                    </span>
                  </button>
                </div>
              </div>

              {/* Quick Alter / Adjust Chips */}
              <div className="space-y-1.5">
                <span className={`text-[11px] font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {translateTerm(language, 'Quick Alter / Adjust')}
                </span>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 sm:gap-1.5">
                  {(editingPart.id === 'bodyWeight'
                    ? weightUnit === 'lbs'
                      ? [
                          { label: '-5', delta: -5 },
                          { label: '-2', delta: -2 },
                          { label: '-1', delta: -1 },
                          { label: '+1', delta: 1 },
                          { label: '+2', delta: 2 },
                          { label: '+5', delta: 5 }
                        ]
                      : [
                          { label: '-2.0', delta: -2 },
                          { label: '-1.0', delta: -1 },
                          { label: '-0.5', delta: -0.5 },
                          { label: '+0.5', delta: 0.5 },
                          { label: '+1.0', delta: 1 },
                          { label: '+2.0', delta: 2 }
                        ]
                    : editingPart.id === 'height'
                    ? heightUnit === 'ft'
                      ? [
                          { label: '-0.5', delta: -0.5 },
                          { label: '-0.2', delta: -0.2 },
                          { label: '-0.1', delta: -0.1 },
                          { label: '+0.1', delta: 0.1 },
                          { label: '+0.2', delta: 0.2 },
                          { label: '+0.5', delta: 0.5 }
                        ]
                      : [
                          { label: '-5', delta: -5 },
                          { label: '-2', delta: -2 },
                          { label: '-1', delta: -1 },
                          { label: '+1', delta: 1 },
                          { label: '+2', delta: 2 },
                          { label: '+5', delta: 5 }
                        ]
                    : [
                        { label: '-1.0', delta: unit === 'cm' ? -2.5 : -1.0 },
                        { label: '-0.5', delta: unit === 'cm' ? -1.0 : -0.5 },
                        { label: '-0.25', delta: unit === 'cm' ? -0.5 : -0.25 },
                        { label: '+0.25', delta: unit === 'cm' ? 0.5 : 0.25 },
                        { label: '+0.5', delta: unit === 'cm' ? 1.0 : 0.5 },
                        { label: '+1.0', delta: unit === 'cm' ? 2.5 : 1.0 }
                      ]
                  ).map((btn, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleQuickAlterInModal(btn.delta)}
                      className={`min-h-[40px] py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer active:scale-95 ${
                        btn.delta < 0
                          ? isDark
                            ? 'bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border-amber-500/30'
                            : 'bg-amber-50 hover:bg-amber-100 text-amber-700 border-amber-300'
                          : isDark
                          ? 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                          : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-300'
                      }`}
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Action Buttons: Back & Save */}
              <div className={`pt-2 flex items-center justify-end gap-2.5 border-t ${isDark ? 'border-blue-900/30' : 'border-slate-200'}`}>
                <button
                  type="button"
                  onClick={() => setEditingPart(null)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer active:scale-95 ${
                    isDark
                      ? 'bg-[#080E1B] hover:bg-[#131F38] text-slate-300 hover:text-white border-blue-900/40'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
                  }`}
                >
                  <span>{translateTerm(language, 'Back')}</span>
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleSaveEditedSize()}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 disabled:cursor-not-allowed text-white text-xs font-bold shadow-lg shadow-blue-600/30 active:scale-95 transition-all cursor-pointer"
                >
                  <span>{isSaving ? translateTerm(language, 'Saving...') : translateTerm(language, 'Save Size')}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
