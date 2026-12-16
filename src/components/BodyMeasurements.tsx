import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { 
  Ruler, 
  RotateCw, 
  RotateCcw, 
  ZoomIn, 
  ZoomOut, 
  ChevronLeft, 
  ChevronRight, 
  Plus, 
  Trash2, 
  Edit3, 
  Check, 
  Calendar, 
  TrendingUp, 
  TrendingDown, 
  Minus, 
  X, 
  Eye, 
  Sparkles, 
  Compass, 
  BarChart2, 
  History, 
  RefreshCw,
  Play,
  Pause
} from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { translateTerm } from '../translations';

// 1. Image mapping using the exact four uploaded reference images
export const views = [
  {
    name: "Front",
    image: "/images/body-front.png",
    angle: 0
  },
  {
    name: "Right",
    image: "/images/body-right.png",
    angle: 90
  },
  {
    name: "Back",
    image: "/images/body-back.png",
    angle: 180
  },
  {
    name: "Left",
    image: "/images/body-left.png",
    angle: 270
  }
];

export interface BodyPartMarkerDef {
  id: string;
  name: string;
  group: 'Upper Body' | 'Arms' | 'Torso' | 'Lower Body';
  defaultInches: number;
  defaultCm: number;
  // Precise anatomical coordinates (% of image) for each view
  positions: {
    Front?: { x: number; y: number };
    Right?: { x: number; y: number };
    Back?: { x: number; y: number };
    Left?: { x: number; y: number };
  };
}

// Body Part Measurement Markers positioned precisely on the anatomical model
export const BODY_MARKERS: BodyPartMarkerDef[] = [
  {
    id: 'shoulders',
    name: 'Shoulders',
    group: 'Upper Body',
    defaultInches: 46.0,
    defaultCm: 116.8,
    positions: {
      Front: { x: 50.0, y: 27.5 },
      Right: { x: 50.5, y: 27.5 },
      Back: { x: 50.0, y: 27.5 },
      Left: { x: 49.5, y: 27.5 }
    }
  },
  {
    id: 'chest',
    name: 'Chest',
    group: 'Upper Body',
    defaultInches: 40.0,
    defaultCm: 101.6,
    positions: {
      Front: { x: 50.0, y: 32.5 },
      Right: { x: 55.5, y: 32.5 },
      Left: { x: 44.5, y: 32.5 }
    }
  },
  {
    id: 'rightBicep',
    name: 'Right Bicep',
    group: 'Arms',
    defaultInches: 15.0,
    defaultCm: 38.1,
    positions: {
      Front: { x: 36.5, y: 36.0 },
      Right: { x: 50.5, y: 36.0 },
      Back: { x: 63.5, y: 36.0 }
    }
  },
  {
    id: 'leftBicep',
    name: 'Left Bicep',
    group: 'Arms',
    defaultInches: 15.0,
    defaultCm: 38.1,
    positions: {
      Front: { x: 63.5, y: 36.0 },
      Back: { x: 36.5, y: 36.0 },
      Left: { x: 49.5, y: 36.0 }
    }
  },
  {
    id: 'rightForearm',
    name: 'Right Forearm',
    group: 'Arms',
    defaultInches: 12.0,
    defaultCm: 30.5,
    positions: {
      Front: { x: 32.5, y: 44.5 },
      Right: { x: 52.0, y: 44.5 },
      Back: { x: 67.5, y: 44.5 }
    }
  },
  {
    id: 'leftForearm',
    name: 'Left Forearm',
    group: 'Arms',
    defaultInches: 12.0,
    defaultCm: 30.5,
    positions: {
      Front: { x: 67.5, y: 44.5 },
      Back: { x: 32.5, y: 44.5 },
      Left: { x: 48.0, y: 44.5 }
    }
  },
  {
    id: 'waist',
    name: 'Waist',
    group: 'Torso',
    defaultInches: 32.0,
    defaultCm: 81.3,
    positions: {
      Front: { x: 50.0, y: 43.0 },
      Right: { x: 52.0, y: 43.0 },
      Back: { x: 50.0, y: 43.0 },
      Left: { x: 48.0, y: 43.0 }
    }
  },
  {
    id: 'rightThigh',
    name: 'Right Thigh',
    group: 'Lower Body',
    defaultInches: 23.0,
    defaultCm: 58.4,
    positions: {
      Front: { x: 44.5, y: 60.5 },
      Right: { x: 51.0, y: 60.5 },
      Back: { x: 55.5, y: 60.5 }
    }
  },
  {
    id: 'leftThigh',
    name: 'Left Thigh',
    group: 'Lower Body',
    defaultInches: 23.0,
    defaultCm: 58.4,
    positions: {
      Front: { x: 55.5, y: 60.5 },
      Back: { x: 44.5, y: 60.5 },
      Left: { x: 49.0, y: 60.5 }
    }
  },
  {
    id: 'rightCalf',
    name: 'Right Calf',
    group: 'Lower Body',
    defaultInches: 15.0,
    defaultCm: 38.1,
    positions: {
      Front: { x: 43.5, y: 72.0 },
      Right: { x: 51.0, y: 72.0 },
      Back: { x: 56.5, y: 72.0 }
    }
  },
  {
    id: 'leftCalf',
    name: 'Left Calf',
    group: 'Lower Body',
    defaultInches: 15.0,
    defaultCm: 38.1,
    positions: {
      Front: { x: 56.5, y: 72.0 },
      Back: { x: 43.5, y: 72.0 },
      Left: { x: 49.0, y: 72.0 }
    }
  }
];

export const BADGE_WIDTH = 18.0;
export const BADGE_HEIGHT = 5.2;

export interface MuscleCalloutDefinition {
  id: string;
  category: 'chest' | 'biceps' | 'legs' | 'forearms' | 'stomach';
  markerId: string;
  name: string;
  defaultInches: number;
  defaultCm: number;
  views: {
    [key in 'Front' | 'Right' | 'Back' | 'Left']?: {
      targetX: number; // pinpoint coordinate on the muscle (% width)
      targetY: number; // pinpoint coordinate on the muscle (% height)
      labelX: number;  // center of the badge label (% width)
      labelY: number;  // center of the badge label (% height)
      side: 'left' | 'right';
    };
  };
}

// Precision dimension arrow callouts connected across the muscle according to size
export const MUSCLE_ARROW_CALLOUTS: MuscleCalloutDefinition[] = [
  // 1. CHEST
  {
    id: 'callout-chest',
    category: 'chest',
    markerId: 'chest',
    name: 'Chest',
    defaultInches: 40.0,
    defaultCm: 101.6,
    views: {
      Front: { targetX: 47.0, targetY: 31.5, labelX: 18.0, labelY: 26.0, side: 'left' },
      Right: { targetX: 55.0, targetY: 32.5, labelX: 82.0, labelY: 28.0, side: 'right' },
      Left: { targetX: 45.0, targetY: 32.5, labelX: 18.0, labelY: 28.0, side: 'left' },
      Back: { targetX: 50.0, targetY: 32.5, labelX: 18.0, labelY: 26.0, side: 'left' }
    }
  },
  // 2. BICEPS (Right and Left upper arm girth)
  {
    id: 'callout-right-bicep',
    category: 'biceps',
    markerId: 'rightBicep',
    name: 'Right Bicep',
    defaultInches: 15.0,
    defaultCm: 38.1,
    views: {
      Front: { targetX: 35.5, targetY: 36.5, labelX: 15.0, labelY: 35.0, side: 'left' },
      Right: { targetX: 50.5, targetY: 36.0, labelX: 18.0, labelY: 36.0, side: 'left' },
      Back: { targetX: 64.5, targetY: 36.5, labelX: 85.0, labelY: 35.0, side: 'right' }
    }
  },
  {
    id: 'callout-left-bicep',
    category: 'biceps',
    markerId: 'leftBicep',
    name: 'Left Bicep',
    defaultInches: 15.0,
    defaultCm: 38.1,
    views: {
      Front: { targetX: 64.5, targetY: 36.5, labelX: 85.0, labelY: 35.0, side: 'right' },
      Left: { targetX: 49.5, targetY: 36.0, labelX: 82.0, labelY: 36.0, side: 'right' },
      Back: { targetX: 35.5, targetY: 36.5, labelX: 15.0, labelY: 35.0, side: 'left' }
    }
  },
  // 3. FOREARMS (Right and Left forearm girth)
  {
    id: 'callout-right-forearm',
    category: 'forearms',
    markerId: 'rightForearm',
    name: 'Right Forearm',
    defaultInches: 12.0,
    defaultCm: 30.5,
    views: {
      Front: { targetX: 31.5, targetY: 46.0, labelX: 13.0, labelY: 46.0, side: 'left' },
      Right: { targetX: 52.0, targetY: 45.0, labelX: 18.0, labelY: 46.0, side: 'left' },
      Back: { targetX: 68.5, targetY: 46.0, labelX: 87.0, labelY: 52.0, side: 'right' }
    }
  },
  {
    id: 'callout-left-forearm',
    category: 'forearms',
    markerId: 'leftForearm',
    name: 'Left Forearm',
    defaultInches: 12.0,
    defaultCm: 30.5,
    views: {
      Front: { targetX: 68.5, targetY: 46.0, labelX: 87.0, labelY: 52.0, side: 'right' },
      Left: { targetX: 48.0, targetY: 45.0, labelX: 82.0, labelY: 46.0, side: 'right' },
      Back: { targetX: 31.5, targetY: 46.0, labelX: 13.0, labelY: 52.0, side: 'left' }
    }
  },
  // 4. STOMACH (Waist / Abdominal breadth)
  {
    id: 'callout-stomach',
    category: 'stomach',
    markerId: 'waist',
    name: 'Stomach',
    defaultInches: 32.0,
    defaultCm: 81.3,
    views: {
      Front: { targetX: 50.0, targetY: 43.5, labelX: 84.0, labelY: 43.5, side: 'right' },
      Right: { targetX: 52.0, targetY: 43.0, labelX: 82.0, labelY: 43.0, side: 'right' },
      Back: { targetX: 50.0, targetY: 43.5, labelX: 18.0, labelY: 43.5, side: 'left' },
      Left: { targetX: 48.0, targetY: 43.0, labelX: 18.0, labelY: 43.0, side: 'left' }
    }
  },
  // 5. LEGS (Thigh breadth)
  {
    id: 'callout-right-leg',
    category: 'legs',
    markerId: 'rightThigh',
    name: 'Right Leg',
    defaultInches: 23.0,
    defaultCm: 58.4,
    views: {
      Front: { targetX: 44.0, targetY: 60.5, labelX: 16.0, labelY: 60.5, side: 'left' },
      Right: { targetX: 51.0, targetY: 60.5, labelX: 82.0, labelY: 60.5, side: 'right' },
      Back: { targetX: 56.0, targetY: 60.5, labelX: 84.0, labelY: 60.5, side: 'right' }
    }
  },
  {
    id: 'callout-left-leg',
    category: 'legs',
    markerId: 'leftThigh',
    name: 'Left Leg',
    defaultInches: 23.0,
    defaultCm: 58.4,
    views: {
      Front: { targetX: 56.0, targetY: 60.5, labelX: 84.0, labelY: 60.5, side: 'right' },
      Left: { targetX: 49.0, targetY: 60.5, labelX: 18.0, labelY: 60.5, side: 'left' },
      Back: { targetX: 44.0, targetY: 60.5, labelX: 16.0, labelY: 60.5, side: 'left' }
    }
  }
];

// Helper to compute clean SVG leader pointer path that points directly at the muscle
export function computeCalloutPointer(
  targetX: number,
  targetY: number,
  labelX: number,
  labelY: number,
  side: 'left' | 'right'
): string {
  const badgeHalfW = BADGE_WIDTH / 2;
  if (side === 'left') {
    const startX = labelX + badgeHalfW;
    const startY = labelY;
    if (Math.abs(labelY - targetY) < 1.0) {
      return `M ${startX} ${startY} L ${targetX} ${targetY}`;
    }
    const midX = startX + (targetX - startX) * 0.45;
    return `M ${startX} ${startY} L ${midX} ${startY} L ${targetX} ${targetY}`;
  } else {
    const startX = labelX - badgeHalfW;
    const startY = labelY;
    if (Math.abs(labelY - targetY) < 1.0) {
      return `M ${startX} ${startY} L ${targetX} ${targetY}`;
    }
    const midX = startX - (startX - targetX) * 0.45;
    return `M ${startX} ${startY} L ${midX} ${startY} L ${targetX} ${targetY}`;
  }
}

export interface MeasurementRecord {
  id: string;
  userId: string;
  bodyPart: string;
  bodyPartName: string;
  value: number;
  unit: 'cm' | 'inches';
  date: string; // YYYY-MM-DD
  createdAt: string;
}

const STORAGE_KEY = 'taskmaster_360_body_measurements';

interface BodyMeasurementsProps {
  isOpen: boolean;
  onClose: () => void;
  language?: string;
  isDark?: boolean;
}

export function BodyMeasurements({
  isOpen,
  onClose,
  language = 'en',
  isDark = true
}: BodyMeasurementsProps) {
  // Navigation tabs: 'visualizer' | 'history' | 'progress'
  const [activeTab, setActiveTab] = useState<'visualizer' | 'history' | 'progress'>('visualizer');

  // 360 Rotation state (0 to 360 degrees)
  const [rotationAngle, setRotationAngle] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartX = useRef(0);
  const startAngleRef = useRef(0);
  const [isAutoSpinning, setIsAutoSpinning] = useState(false);
  const autoSpinRef = useRef<number | null>(null);

  // Zoom state
  const [zoomLevel, setZoomLevel] = useState(1.0);

  // Stage measurement bounds to anchor markers directly onto anatomy image
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [imageBounds, setImageBounds] = useState({ left: 0, top: 0, width: 0, height: 0 });

  // Add / Edit Measurement Popup state
  const [popupMarker, setPopupMarker] = useState<BodyPartMarkerDef | null>(null);
  const [editingRecord, setEditingRecord] = useState<MeasurementRecord | null>(null);
  const [inputValue, setInputValue] = useState('');
  const [inputUnit, setInputUnit] = useState<'cm' | 'inches'>('inches');
  const [inputDate, setInputDate] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [inputError, setInputError] = useState('');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  // Persistent Measurements list
  const [records, setRecords] = useState<MeasurementRecord[]>([]);

  // Selected body part for progress chart
  const [selectedProgressPart, setSelectedProgressPart] = useState<string>('chest');

  // Load persistent records from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed: MeasurementRecord[] = JSON.parse(saved);
        setRecords(parsed);
      } else {
        const sampleDate = format(new Date(), 'yyyy-MM-dd');
        const prevDate = format(new Date(Date.now() - 14 * 86400000), 'yyyy-MM-dd');
        const initialSamples: MeasurementRecord[] = [
          { id: 'sample-1', userId: 'user', bodyPart: 'chest', bodyPartName: 'Chest', value: 40.0, unit: 'inches', date: prevDate, createdAt: prevDate },
          { id: 'sample-2', userId: 'user', bodyPart: 'chest', bodyPartName: 'Chest', value: 41.5, unit: 'inches', date: sampleDate, createdAt: sampleDate },
          { id: 'sample-3', userId: 'user', bodyPart: 'waist', bodyPartName: 'Waist', value: 33.0, unit: 'inches', date: prevDate, createdAt: prevDate },
          { id: 'sample-4', userId: 'user', bodyPart: 'waist', bodyPartName: 'Waist', value: 31.8, unit: 'inches', date: sampleDate, createdAt: sampleDate },
          { id: 'sample-5', userId: 'user', bodyPart: 'leftBicep', bodyPartName: 'Left Bicep', value: 15.0, unit: 'inches', date: prevDate, createdAt: prevDate },
          { id: 'sample-6', userId: 'user', bodyPart: 'leftBicep', bodyPartName: 'Left Bicep', value: 15.5, unit: 'inches', date: sampleDate, createdAt: sampleDate },
          { id: 'sample-7', userId: 'user', bodyPart: 'shoulders', bodyPartName: 'Shoulders', value: 46.0, unit: 'inches', date: sampleDate, createdAt: sampleDate },
          { id: 'sample-8', userId: 'user', bodyPart: 'rightThigh', bodyPartName: 'Right Thigh', value: 23.5, unit: 'inches', date: sampleDate, createdAt: sampleDate },
        ];
        setRecords(initialSamples);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(initialSamples));
      }
    } catch (e) {
      console.error('Failed to load measurements', e);
    }
  }, [isOpen]);

  const saveRecords = (newRecords: MeasurementRecord[]) => {
    setRecords(newRecords);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(newRecords));
    } catch (e) {
      console.error('Failed to save measurements', e);
    }
  };

  // Determine active view from rotation angle
  // 0°: Front, 90°: Right, 180°: Back, 270°: Left
  const currentView = useMemo(() => {
    const normalized = ((rotationAngle % 360) + 360) % 360;
    if (normalized >= 45 && normalized < 135) return views[1]; // Right
    if (normalized >= 135 && normalized < 225) return views[2]; // Back
    if (normalized >= 225 && normalized < 315) return views[3]; // Left
    return views[0]; // Front
  }, [rotationAngle]);

  // Compute exact rendered image coordinates inside the .bm-body-stage container
  const updateImageBounds = useCallback(() => {
    if (!stageRef.current) return;
    const stageWidth = stageRef.current.clientWidth;
    const stageHeight = stageRef.current.clientHeight;
    const imageAspect = 1792 / 2400; // Original aspect ratio of reference images

    let renderedWidth = stageWidth;
    let renderedHeight = stageHeight;
    let leftOffset = 0;
    let topOffset = 0;

    const stageAspect = stageWidth / stageHeight;
    if (stageAspect > imageAspect) {
      // Height is the limiting dimension
      renderedHeight = stageHeight;
      renderedWidth = stageHeight * imageAspect;
      leftOffset = (stageWidth - renderedWidth) / 2;
    } else {
      // Width is the limiting dimension
      renderedWidth = stageWidth;
      renderedHeight = stageWidth / imageAspect;
      topOffset = (stageHeight - renderedHeight) / 2;
    }

    setImageBounds({
      left: leftOffset,
      top: topOffset,
      width: renderedWidth,
      height: renderedHeight
    });
  }, []);

  useEffect(() => {
    updateImageBounds();
    window.addEventListener('resize', updateImageBounds);
    return () => window.removeEventListener('resize', updateImageBounds);
  }, [updateImageBounds, isOpen, activeTab, zoomLevel]);

  // Preload all 4 view images on mount for instantaneous, flicker-free rotation
  useEffect(() => {
    views.forEach(v => {
      const img = new Image();
      img.src = v.image;
    });
  }, []);

  // Animation refs for smooth interaction & physics
  const smoothRotateRef = useRef<number | null>(null);
  const inertiaRef = useRef<number | null>(null);
  const lastDragTimeRef = useRef<number>(0);
  const lastDragXRef = useRef<number>(0);
  const velocityRef = useRef<number>(0);

  // Muscle filter category for focused viewing
  const [selectedMuscleCategory, setSelectedMuscleCategory] = useState<'all' | 'chest' | 'biceps' | 'forearms' | 'stomach' | 'legs'>('all');
  const [hoveredCalloutId, setHoveredCalloutId] = useState<string | null>(null);

  // Smooth Auto-Spin animation
  useEffect(() => {
    if (isAutoSpinning) {
      if (smoothRotateRef.current) cancelAnimationFrame(smoothRotateRef.current);
      if (inertiaRef.current) cancelAnimationFrame(inertiaRef.current);

      const step = () => {
        setRotationAngle(prev => (prev + 0.6) % 360);
        autoSpinRef.current = requestAnimationFrame(step);
      };
      autoSpinRef.current = requestAnimationFrame(step);
    } else if (autoSpinRef.current) {
      cancelAnimationFrame(autoSpinRef.current);
    }
    return () => {
      if (autoSpinRef.current) cancelAnimationFrame(autoSpinRef.current);
    };
  }, [isAutoSpinning]);

  // Smooth interpolation to target angle (shortest angular distance with cubic ease-out)
  const smoothRotateTo = useCallback((targetAngle: number) => {
    if (isAutoSpinning) setIsAutoSpinning(false);
    if (smoothRotateRef.current) cancelAnimationFrame(smoothRotateRef.current);
    if (inertiaRef.current) cancelAnimationFrame(inertiaRef.current);

    const start = rotationAngle;
    let diff = ((targetAngle - start) % 360 + 540) % 360 - 180;
    const target = start + diff;
    const startTime = performance.now();
    const duration = 340; // ms

    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      // Cubic ease-out
      const ease = 1 - Math.pow(1 - progress, 3);
      const current = start + diff * ease;
      setRotationAngle(((current % 360) + 360) % 360);

      if (progress < 1) {
        smoothRotateRef.current = requestAnimationFrame(step);
      } else {
        smoothRotateRef.current = null;
        setRotationAngle(((target % 360) + 360) % 360);
      }
    };

    smoothRotateRef.current = requestAnimationFrame(step);
  }, [isAutoSpinning, rotationAngle]);

  const stepRotate = useCallback((delta: number) => {
    const target = Math.round((rotationAngle + delta) / 15) * 15;
    smoothRotateTo((target % 360 + 360) % 360);
  }, [rotationAngle, smoothRotateTo]);

  // Pointer drag with full pointer-capture and realistic inertia decay
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if (isAutoSpinning) setIsAutoSpinning(false);
    if (smoothRotateRef.current) cancelAnimationFrame(smoothRotateRef.current);
    if (inertiaRef.current) cancelAnimationFrame(inertiaRef.current);

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture unsupported
    }

    setIsDragging(true);
    dragStartX.current = e.clientX;
    startAngleRef.current = rotationAngle;
    lastDragXRef.current = e.clientX;
    lastDragTimeRef.current = performance.now();
    velocityRef.current = 0;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    const now = performance.now();
    const dt = Math.max(1, now - lastDragTimeRef.current);
    const dx = e.clientX - lastDragXRef.current;

    velocityRef.current = dx / dt;
    lastDragXRef.current = e.clientX;
    lastDragTimeRef.current = now;

    const totalDeltaX = e.clientX - dragStartX.current;
    const newAngle = (startAngleRef.current + totalDeltaX * 0.65) % 360;
    setRotationAngle((newAngle + 360) % 360);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    setIsDragging(false);

    // Apply natural friction inertia when user flicks the stage
    const v0 = velocityRef.current;
    if (Math.abs(v0) > 0.08) {
      let currentVelocity = Math.max(-10, Math.min(10, v0 * 12));
      const stepInertia = () => {
        currentVelocity *= 0.93; // Smooth velocity decay
        if (Math.abs(currentVelocity) < 0.04) {
          inertiaRef.current = null;
          return;
        }
        setRotationAngle(prev => ((prev + currentVelocity) % 360 + 360) % 360);
        inertiaRef.current = requestAnimationFrame(stepInertia);
      };
      inertiaRef.current = requestAnimationFrame(stepInertia);
    }
  };

  const snapToView = (targetAngle: number) => {
    smoothRotateTo(targetAngle);
  };

  const handleZoomIn = () => setZoomLevel(prev => Math.min(2.0, Math.round((prev + 0.25) * 100) / 100));
  const handleZoomOut = () => setZoomLevel(prev => Math.max(0.85, Math.round((prev - 0.25) * 100) / 100));
  const handleResetZoom = () => setZoomLevel(1.0);

  // Latest measurement dictionary
  const latestMeasurements = useMemo(() => {
    const map: Record<string, MeasurementRecord> = {};
    const sorted = [...records].sort((a, b) => a.date.localeCompare(b.date));
    sorted.forEach(rec => {
      map[rec.bodyPart] = rec;
    });
    return map;
  }, [records]);

  // Unit toggle for 360 visualizer arrow callouts ('inches' | 'cm')
  const [displayUnit, setDisplayUnit] = useState<'inches' | 'cm'>('inches');
  const [showArrowMarks, setShowArrowMarks] = useState<boolean>(true);

  // Helper to format muscle size for callouts (shows custom recorded size if logged, else baseline anatomical size)
  const getCalloutSize = useCallback((markerId: string, defaultInches: number, defaultCm: number) => {
    const latest = latestMeasurements[markerId];
    if (latest) {
      if (displayUnit === 'inches') {
        const val = latest.unit === 'inches' ? latest.value : Math.round((latest.value / 2.54) * 10) / 10;
        return `${val} in`;
      } else {
        const val = latest.unit === 'cm' ? latest.value : Math.round((latest.value * 2.54) * 10) / 10;
        return `${val} cm`;
      }
    }
    return displayUnit === 'inches' ? `${defaultInches} in` : `${defaultCm} cm`;
  }, [latestMeasurements, displayUnit]);

  // Compute active arrow callouts visible in the current viewing angle
  const activeCallouts = useMemo(() => {
    const currentViewName = currentView.name as 'Front' | 'Right' | 'Back' | 'Left';
    return MUSCLE_ARROW_CALLOUTS
      .filter(callout => selectedMuscleCategory === 'all' || callout.category === selectedMuscleCategory)
      .map(callout => {
        const viewPos = callout.views[currentViewName];
        if (!viewPos) return null;

        const pointerPath = computeCalloutPointer(
          viewPos.targetX,
          viewPos.targetY,
          viewPos.labelX,
          viewPos.labelY,
          viewPos.side
        );

        const sizeText = getCalloutSize(callout.markerId, callout.defaultInches, callout.defaultCm);
        const badgeX = viewPos.labelX - BADGE_WIDTH / 2;
        const badgeY = viewPos.labelY - BADGE_HEIGHT / 2;

        return {
          ...callout,
          ...viewPos,
          pointerPath,
          sizeText,
          badgeX,
          badgeY,
          badgeW: BADGE_WIDTH,
          badgeH: BADGE_HEIGHT
        };
      }).filter(Boolean) as (MuscleCalloutDefinition & {
        targetX: number;
        targetY: number;
        labelX: number;
        labelY: number;
        side: 'left' | 'right';
        pointerPath: string;
        sizeText: string;
        badgeX: number;
        badgeY: number;
        badgeW: number;
        badgeH: number;
      })[];
  }, [currentView, getCalloutSize, selectedMuscleCategory]);

  // Click on a (+) marker
  const handleMarkerClick = (marker: BodyPartMarkerDef, e: React.MouseEvent) => {
    e.stopPropagation();
    setPopupMarker(marker);
    setEditingRecord(null);

    const latest = latestMeasurements[marker.id];
    if (latest) {
      setInputValue(latest.value.toString());
      setInputUnit(latest.unit);
    } else {
      setInputValue(inputUnit === 'inches' ? marker.defaultInches.toString() : marker.defaultCm.toString());
    }
    setInputDate(format(new Date(), 'yyyy-MM-dd'));
    setInputError('');
  };

  // Open Edit Popup from History list
  const handleEditFromHistory = (record: MeasurementRecord) => {
    const marker = BODY_MARKERS.find(m => m.id === record.bodyPart) || {
      id: record.bodyPart,
      name: record.bodyPartName,
      group: 'Upper Body' as const,
      defaultInches: record.value,
      defaultCm: record.value * 2.54,
      positions: {}
    };
    setPopupMarker(marker);
    setEditingRecord(record);
    setInputValue(record.value.toString());
    setInputUnit(record.unit);
    setInputDate(record.date);
    setInputError('');
  };

  // Save measurement popup handler
  const handleSaveMeasurement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!popupMarker) return;

    const numVal = parseFloat(inputValue);
    if (isNaN(numVal) || numVal <= 0) {
      setInputError(translateTerm(language, 'Please enter a valid positive measurement size.'));
      return;
    }
    if (!inputDate) {
      setInputError(translateTerm(language, 'Please select a date.'));
      return;
    }

    if (editingRecord) {
      const updated = records.map(r => 
        r.id === editingRecord.id 
          ? { ...r, value: numVal, unit: inputUnit, date: inputDate }
          : r
      );
      saveRecords(updated);
    } else {
      const newRec: MeasurementRecord = {
        id: `meas_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        userId: 'user',
        bodyPart: popupMarker.id,
        bodyPartName: popupMarker.name,
        value: numVal,
        unit: inputUnit,
        date: inputDate,
        createdAt: new Date().toISOString()
      };
      saveRecords([newRec, ...records]);
    }

    setPopupMarker(null);
    setEditingRecord(null);
    setInputError('');
  };

  const handleDeleteRecord = (id: string) => {
    setPendingDeleteId(id);
  };

  const confirmDeleteRecord = () => {
    if (!pendingDeleteId) return;
    const updated = records.filter(r => r.id !== pendingDeleteId);
    saveRecords(updated);
    setPendingDeleteId(null);
  };

  // Grouped history comparisons
  const historyComparison = useMemo(() => {
    const grouped: Record<string, MeasurementRecord[]> = {};
    records.forEach(rec => {
      if (!grouped[rec.bodyPart]) grouped[rec.bodyPart] = [];
      grouped[rec.bodyPart].push(rec);
    });

    return Object.entries(grouped).map(([partId, list]) => {
      const sorted = [...list].sort((a, b) => b.date.localeCompare(a.date));
      const current = sorted[0];
      const previous = sorted[1] || null;

      let difference: number | null = null;
      let trend: 'increase' | 'decrease' | 'neutral' = 'neutral';

      if (previous) {
        let prevVal = previous.value;
        if (previous.unit !== current.unit) {
          prevVal = current.unit === 'inches' ? prevVal / 2.54 : prevVal * 2.54;
        }
        difference = Math.round((current.value - prevVal) * 10) / 10;
        if (difference > 0) trend = 'increase';
        else if (difference < 0) trend = 'decrease';
        else trend = 'neutral';
      }

      return {
        partId,
        bodyPartName: current.bodyPartName,
        current,
        previous,
        difference,
        trend,
        allLogs: sorted
      };
    }).sort((a, b) => a.bodyPartName.localeCompare(b.bodyPartName));
  }, [records]);

  // Progress chart data for selected body part
  const progressData = useMemo(() => {
    const partLogs = records
      .filter(r => r.bodyPart === selectedProgressPart)
      .sort((a, b) => a.date.localeCompare(b.date));

    if (partLogs.length === 0) return null;

    const baseUnit = partLogs[partLogs.length - 1].unit;
    const normalizedPoints = partLogs.map(log => {
      let val = log.value;
      if (log.unit !== baseUnit) {
        val = baseUnit === 'inches' ? val / 2.54 : val * 2.54;
      }
      return {
        id: log.id,
        date: log.date,
        value: Math.round(val * 10) / 10,
        unit: baseUnit
      };
    });

    const starting = normalizedPoints[0];
    const current = normalizedPoints[normalizedPoints.length - 1];
    const totalChange = Math.round((current.value - starting.value) * 10) / 10;

    const values = normalizedPoints.map(p => p.value);
    const minVal = Math.min(...values);
    const maxVal = Math.max(...values);

    return {
      points: normalizedPoints,
      starting,
      current,
      totalChange,
      unit: baseUnit,
      minVal,
      maxVal
    };
  }, [records, selectedProgressPart]);

  if (!isOpen) return null;

  const currentViewName = currentView.name as 'Front' | 'Right' | 'Back' | 'Left';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/90 backdrop-blur-md animate-in fade-in duration-200">
      <div 
        className="w-full max-w-5xl h-[95vh] max-h-[920px] flex flex-col rounded-3xl bg-[#0B1120] border border-blue-900/50 shadow-2xl shadow-blue-950/70 overflow-hidden text-white"
        onClick={e => e.stopPropagation()}
      >
        {/* ================================================================= */}
        {/* TAB CONTROLS & CLOSE                                              */}
        {/* ================================================================= */}
        <div className="px-4 py-3 sm:px-6 sm:py-3.5 bg-[#0E172A] border-b border-blue-900/40 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 p-1.5 rounded-2xl bg-[#090E1A] border border-blue-900/50 shadow-inner">
            <button
              type="button"
              onClick={() => setActiveTab('visualizer')}
              className={`px-5 py-2 sm:px-6 sm:py-2.5 rounded-xl text-sm sm:text-base font-extrabold tracking-wide transition-all flex items-center justify-center gap-2 cursor-pointer ${
                activeTab === 'visualizer'
                  ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/40'
                  : 'text-blue-300/80 hover:text-white hover:bg-white/5'
              }`}
            >
              <span>{translateTerm(language, '360° Visualizer')}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`px-5 py-2 sm:px-6 sm:py-2.5 rounded-xl text-sm sm:text-base font-extrabold tracking-wide transition-all flex items-center justify-center gap-2 cursor-pointer ${
                activeTab === 'history'
                  ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/40'
                  : 'text-blue-300/80 hover:text-white hover:bg-white/5'
              }`}
            >
              <span>{translateTerm(language, 'Measurement History')}</span>
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            {activeTab === 'visualizer' && (
              <div className="flex items-center gap-1 p-1 rounded-xl bg-[#090E1A] border border-blue-900/50 text-xs shadow-inner">
                <span className="text-[11px] font-bold text-slate-400 px-1.5 hidden sm:inline">
                  {translateTerm(language, 'Sizes')}:
                </span>
                <button
                  type="button"
                  onClick={() => setDisplayUnit('inches')}
                  className={`px-2.5 py-1 rounded-lg font-black transition-all cursor-pointer ${
                    displayUnit === 'inches'
                      ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/30'
                      : 'text-slate-400 hover:text-white'
                  }`}
                  title={translateTerm(language, 'Show sizes in inches')}
                >
                  IN
                </button>
                <button
                  type="button"
                  onClick={() => setDisplayUnit('cm')}
                  className={`px-2.5 py-1 rounded-lg font-black transition-all cursor-pointer ${
                    displayUnit === 'cm'
                      ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/30'
                      : 'text-slate-400 hover:text-white'
                  }`}
                  title={translateTerm(language, 'Show sizes in centimeters')}
                >
                  CM
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              className="w-10 h-10 rounded-2xl bg-white/5 hover:bg-white/10 text-blue-300 hover:text-white active:scale-95 flex items-center justify-center transition-all cursor-pointer shrink-0 border border-blue-900/30"
              title={translateTerm(language, 'Close')}
            >
              <X className="w-5 h-5 stroke-[2.5]" />
            </button>
          </div>
        </div>

        {/* ================================================================= */}
        {/* MAIN BODY VIEW                                                    */}
        {/* ================================================================= */}
        <div className="flex-1 overflow-hidden relative flex flex-col bg-[#000]">
          
          {/* TAB 1: 360° VISUALIZER */}
          {activeTab === 'visualizer' && (
            <div className="flex-1 w-full h-full relative flex flex-col items-center justify-center select-none overflow-hidden bg-[#000]">

              {/* TOP MUSCLE QUICK FOCUS STRIP */}
              <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 px-3 py-1.5 rounded-2xl bg-[#090E1A]/85 backdrop-blur-md border border-cyan-500/25 shadow-lg flex items-center gap-1.5 max-w-[95%] overflow-x-auto custom-scrollbar">
                <span className="text-[10px] font-extrabold text-cyan-400 uppercase tracking-widest px-1 shrink-0">
                  {translateTerm(language, 'Muscles')}:
                </span>
                {[
                  { id: 'all', label: 'All (5)' },
                  { id: 'chest', label: 'Chest', angle: 0 },
                  { id: 'biceps', label: 'Biceps', angle: 0 },
                  { id: 'forearms', label: 'Forearms', angle: 0 },
                  { id: 'stomach', label: 'Stomach', angle: 0 },
                  { id: 'legs', label: 'Legs', angle: 0 }
                ].map((item) => {
                  const isSelected = selectedMuscleCategory === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSelectedMuscleCategory(item.id as any);
                        if (item.angle !== undefined) {
                          smoothRotateTo(item.angle);
                        }
                      }}
                      className={`px-2.5 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                        isSelected
                          ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/40 font-black'
                          : 'text-slate-300 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              {/* Exact required CSS classes: .bm-body-stage and .bm-body-image */}
              <div 
                ref={stageRef}
                className="bm-body-stage cursor-grab active:cursor-grabbing touch-none relative select-none"
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                style={{
                  transform: `scale(${zoomLevel})`,
                  transition: isDragging ? 'none' : 'transform 0.15s ease-out'
                }}
              >
                {/* Stacked preloaded view images for instantaneous smooth crossfade */}
                {views.map((v) => {
                  const isVisible = v.name === currentView.name;
                  return (
                    <img
                      key={v.name}
                      src={v.image}
                      alt={`${v.name} anatomical human body`}
                      className={`bm-body-image absolute inset-0 w-full h-full object-contain pointer-events-none transition-opacity duration-200 ease-out select-none ${
                        isVisible ? 'opacity-100 z-10' : 'opacity-0 z-0'
                      }`}
                      draggable={false}
                    />
                  );
                })}

                {/* ANATOMICAL OVERLAYS: MARKERS & DIMENSION ARROWS */}
                <div 
                  className="absolute pointer-events-none z-20"
                  style={{
                    left: `${imageBounds.left}px`,
                    top: `${imageBounds.top}px`,
                    width: `${imageBounds.width}px`,
                    height: `${imageBounds.height}px`
                  }}
                >
                  {/* SVG DIMENSION ARROW MARKS & CONNECTED MUSCLE SIZES */}
                  {showArrowMarks && (
                    <svg
                      className="absolute inset-0 w-full h-full pointer-events-none overflow-visible z-20"
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                    >
                      <defs>
                        {/* High-definition cyan arrowhead marker pointing directly into muscle tissue */}
                        <marker
                          id="cyan-pointer-arrow"
                          viewBox="0 0 12 12"
                          refX="11"
                          refY="6"
                          markerWidth="5"
                          markerHeight="5"
                          orient="auto"
                        >
                          <path d="M 0 1.5 L 12 6 L 0 10.5 L 3.5 6 z" fill="#22D3EE" stroke="#0891B2" strokeWidth="0.5" />
                        </marker>

                        {/* Subtle cyan glow filter */}
                        <filter id="cyan-glow" x="-20%" y="-20%" width="140%" height="140%">
                          <feDropShadow dx="0" dy="0" stdDeviation="0.6" floodColor="#06B6D4" floodOpacity="0.8" />
                        </filter>

                        {/* Dark shadow for high contrast badge */}
                        <filter id="badge-shadow" x="-30%" y="-30%" width="160%" height="160%">
                          <feDropShadow dx="0" dy="1" stdDeviation="0.8" floodColor="#000000" floodOpacity="0.9" />
                        </filter>
                      </defs>

                      {activeCallouts.map(callout => {
                        const marker = BODY_MARKERS.find(m => m.id === callout.markerId);
                        const isHovered = hoveredCalloutId === callout.id;

                        return (
                          <g
                            key={`muscle-pointer-${callout.id}`}
                            className="cursor-pointer pointer-events-auto group transition-all duration-200"
                            onMouseEnter={() => setHoveredCalloutId(callout.id)}
                            onMouseLeave={() => setHoveredCalloutId(null)}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (marker) handleMarkerClick(marker, e as unknown as React.MouseEvent);
                            }}
                          >
                            <title>{`${callout.name}: ${callout.sizeText} (${translateTerm(language, 'Click to log or update measurement')})`}</title>

                            {/* 1. Underlying dark contrast line for leader pointer arrow */}
                            <path
                              d={callout.pointerPath}
                              fill="none"
                              stroke="#000000"
                              strokeWidth={isHovered ? 1.8 : 1.3}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              opacity="0.9"
                            />

                            {/* 2. Seamless cyan pointer arrow pointing directly to the muscle */}
                            <path
                              d={callout.pointerPath}
                              fill="none"
                              stroke={isHovered ? '#38BDF8' : '#06B6D4'}
                              strokeWidth={isHovered ? 0.95 : 0.7}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              markerEnd="url(#cyan-pointer-arrow)"
                              filter="url(#cyan-glow)"
                              className="transition-all duration-200"
                            />

                            {/* 3. Pinpoint radar target ring on the exact muscle tissue site */}
                            <circle
                              cx={callout.targetX}
                              cy={callout.targetY}
                              r={isHovered ? 1.8 : 1.4}
                              fill="none"
                              stroke={isHovered ? '#38BDF8' : '#22D3EE'}
                              strokeWidth="0.4"
                              strokeDasharray="1.2 0.8"
                              opacity="0.9"
                              className="transition-all duration-200"
                            />
                            {/* 4. Glowing center core dot on the muscle */}
                            <circle
                              cx={callout.targetX}
                              cy={callout.targetY}
                              r={isHovered ? 0.95 : 0.75}
                              fill="#22D3EE"
                              stroke="#FFFFFF"
                              strokeWidth="0.3"
                              filter="url(#cyan-glow)"
                              className="transition-all duration-200"
                            />

                            {/* 5. Muscle Size Badge displaying muscle name and size */}
                            <rect
                              x={callout.badgeX}
                              y={callout.badgeY}
                              width={callout.badgeW}
                              height={callout.badgeH}
                              rx="1.5"
                              fill={isHovered ? '#0E1B38' : '#070E1E'}
                              stroke={isHovered ? '#38BDF8' : '#06B6D4'}
                              strokeWidth={isHovered ? 0.7 : 0.5}
                              filter="url(#badge-shadow)"
                              className="transition-all duration-200"
                            />
                            <text
                              x={callout.labelX}
                              y={callout.badgeY + 2.1}
                              textAnchor="middle"
                              fill={isHovered ? '#A5F3FC' : '#67E8F9'}
                              fontSize="1.5"
                              fontWeight="900"
                              letterSpacing="0.06em"
                              className="select-none pointer-events-none transition-colors duration-200"
                            >
                              {callout.name.toUpperCase()}
                            </text>
                            <text
                              x={callout.labelX}
                              y={callout.badgeY + 4.2}
                              textAnchor="middle"
                              fill="#FFFFFF"
                              fontSize="2.0"
                              fontWeight="900"
                              className="select-none pointer-events-none"
                            >
                              {callout.sizeText}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  )}

                </div>
              </div>

              {/* BOTTOM 360° CONTROL HUD */}
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 w-[95%] max-w-2xl px-3.5 py-2 rounded-2xl bg-[#090E1A]/90 backdrop-blur-xl border border-cyan-500/30 shadow-2xl shadow-cyan-950/60 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-3 flex-wrap sm:flex-nowrap">
                  {/* 4 Angle Presets */}
                  <div className="flex items-center gap-1 p-0.5 rounded-xl bg-slate-900/90 border border-slate-800 shrink-0">
                    {views.map((v) => {
                      const isActive = currentView.name === v.name;
                      return (
                        <button
                          key={v.name}
                          type="button"
                          onClick={() => smoothRotateTo(v.angle)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                            isActive
                              ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/40 font-black'
                              : 'text-slate-400 hover:text-white hover:bg-white/5'
                          }`}
                        >
                          {v.name}
                        </button>
                      );
                    })}
                  </div>

                  {/* Scrubber slider & live degree */}
                  <div className="flex-1 flex items-center gap-2 min-w-[150px]">
                    <button
                      type="button"
                      onClick={() => stepRotate(-15)}
                      className="p-1 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-white/5 transition-colors cursor-pointer"
                      title="Rotate -15°"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>

                    <input
                      type="range"
                      min="0"
                      max="359"
                      value={Math.round(rotationAngle)}
                      onChange={(e) => {
                        if (isAutoSpinning) setIsAutoSpinning(false);
                        if (inertiaRef.current) cancelAnimationFrame(inertiaRef.current);
                        if (smoothRotateRef.current) cancelAnimationFrame(smoothRotateRef.current);
                        setRotationAngle(Number(e.target.value));
                      }}
                      className="flex-1 h-1.5 bg-slate-800 rounded-lg appearance-none cursor-ew-resize accent-cyan-400"
                    />

                    <button
                      type="button"
                      onClick={() => stepRotate(15)}
                      className="p-1 rounded-lg text-slate-400 hover:text-cyan-300 hover:bg-white/5 transition-colors cursor-pointer"
                      title="Rotate +15°"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>

                    <span className="w-10 text-right text-[11px] font-mono font-bold text-cyan-300 shrink-0">
                      {Math.round(rotationAngle)}°
                    </span>
                  </div>

                  {/* Auto-Spin & Zoom Controls */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setIsAutoSpinning(prev => !prev)}
                      className={`px-2.5 py-1 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer border ${
                        isAutoSpinning
                          ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/50 shadow-lg shadow-cyan-500/20'
                          : 'bg-white/5 hover:bg-white/10 text-slate-300 border-slate-700/60'
                      }`}
                      title={isAutoSpinning ? 'Pause Auto-Spin' : 'Start 360° Auto-Spin'}
                    >
                      {isAutoSpinning ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                      <span className="hidden sm:inline">{isAutoSpinning ? 'Pause' : 'Spin 360°'}</span>
                    </button>

                    <div className="flex items-center p-0.5 rounded-xl bg-slate-900/90 border border-slate-800">
                      <button
                        type="button"
                        onClick={handleZoomOut}
                        disabled={zoomLevel <= 0.85}
                        className="p-1 rounded-lg text-slate-400 hover:text-white disabled:opacity-30 disabled:hover:text-slate-400 transition-colors cursor-pointer"
                        title="Zoom Out"
                      >
                        <ZoomOut className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={handleResetZoom}
                        className="px-1.5 text-[10px] font-mono font-bold text-slate-400 hover:text-cyan-300 transition-colors cursor-pointer"
                        title="Reset Zoom"
                      >
                        {Math.round(zoomLevel * 100)}%
                      </button>
                      <button
                        type="button"
                        onClick={handleZoomIn}
                        disabled={zoomLevel >= 2.0}
                        className="p-1 rounded-lg text-slate-400 hover:text-white disabled:opacity-30 disabled:hover:text-slate-400 transition-colors cursor-pointer"
                        title="Zoom In"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: MEASUREMENT HISTORY */}
          {activeTab === 'history' && (
            <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-6 space-y-4 bg-[#0B1120]">
              <div className="flex items-center justify-between gap-3 border-b border-blue-900/30 pb-3 flex-wrap">
                <div>
                  <h4 className="text-base font-bold text-white">
                    {translateTerm(language, 'Body Measurement History')}
                  </h4>
                  <p className="text-xs text-blue-300/70">
                    {translateTerm(language, 'Compare current measurements against previous logs with automatic difference tracking')}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
                    <span className="flex items-center gap-1 text-emerald-400">
                      <TrendingUp className="w-3.5 h-3.5" /> {translateTerm(language, 'Increase')}
                    </span>
                    <span className="text-slate-600">•</span>
                    <span className="flex items-center gap-1 text-red-400">
                      <TrendingDown className="w-3.5 h-3.5" /> {translateTerm(language, 'Decrease')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPopupMarker(BODY_MARKERS[0]);
                      setEditingRecord(null);
                      setInputValue(BODY_MARKERS[0].defaultInches.toString());
                      setInputUnit('inches');
                      setInputDate(format(new Date(), 'yyyy-MM-dd'));
                      setInputError('');
                    }}
                    className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-md"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{translateTerm(language, 'Add Measurement')}</span>
                  </button>
                </div>
              </div>

              {historyComparison.length === 0 ? (
                <div className="p-10 rounded-3xl bg-[#0D1527] border border-blue-900/40 text-center space-y-2">
                  <Ruler className="w-10 h-10 mx-auto text-blue-400 opacity-60" />
                  <p className="text-sm font-bold text-white">
                    {translateTerm(language, 'No measurements recorded yet')}
                  </p>
                  <p className="text-xs text-blue-300/70 max-w-sm mx-auto">
                    {translateTerm(language, 'Click any muscle size callout on the 360° body model or click Add Measurement to log your first entry.')}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {historyComparison.map(item => {
                    const { current, previous, difference, trend } = item;
                    return (
                      <div
                        key={item.partId}
                        className="p-4 rounded-2xl bg-[#0D1527] border border-blue-900/40 hover:border-blue-700/50 transition-all flex flex-col justify-between gap-3 group shadow-md"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-white">
                              {translateTerm(language, item.bodyPartName)}
                            </span>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleEditFromHistory(current)}
                              className="p-1.5 rounded-lg text-blue-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                              title={translateTerm(language, 'Edit measurement')}
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteRecord(current.id)}
                              className="p-1.5 rounded-lg text-red-400/75 hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                              title={translateTerm(language, 'Delete measurement')}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Values grid */}
                        <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-[#090E1A] border border-blue-900/30 text-center">
                          <div>
                            <span className="text-[10px] text-slate-400 font-medium block">
                              {translateTerm(language, 'Previous')}
                            </span>
                            <span className="text-xs font-bold text-slate-300">
                              {previous ? `${previous.value} ${previous.unit}` : '—'}
                            </span>
                          </div>

                          <div>
                            <span className="text-[10px] text-blue-300 font-medium block">
                              {translateTerm(language, 'Current')}
                            </span>
                            <span className="text-sm font-black text-white">
                              {current.value} {current.unit}
                            </span>
                          </div>

                          <div>
                            <span className="text-[10px] text-slate-400 font-medium block">
                              {translateTerm(language, 'Difference')}
                            </span>
                            {difference !== null ? (
                              <span className={`text-xs font-bold flex items-center justify-center gap-0.5 ${
                                trend === 'increase' 
                                  ? 'text-emerald-400' 
                                  : trend === 'decrease' 
                                  ? 'text-red-400' 
                                  : 'text-slate-400'
                              }`}>
                                {trend === 'increase' && <TrendingUp className="w-3 h-3 stroke-[2.5]" />}
                                {trend === 'decrease' && <TrendingDown className="w-3 h-3 stroke-[2.5]" />}
                                {trend === 'neutral' && <Minus className="w-3 h-3" />}
                                <span>{difference > 0 ? `+${difference}` : difference} {current.unit}</span>
                              </span>
                            ) : (
                              <span className="text-xs font-bold text-slate-500">—</span>
                            )}
                          </div>
                        </div>

                        {/* Footer: Date */}
                        <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1 border-t border-blue-900/20">
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-blue-400" />
                            <span>{translateTerm(language, 'Updated')}: {current.date}</span>
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: PROGRESS TRACKING */}
          {activeTab === 'progress' && (
            <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-6 space-y-4 bg-[#0B1120]">
              <div className="flex items-center justify-between gap-3 border-b border-blue-900/30 pb-3 flex-wrap">
                <div>
                  <h4 className="text-base font-bold text-white">
                    {translateTerm(language, 'Body Part Progress & Trends')}
                  </h4>
                  <p className="text-xs text-blue-300/70">
                    {translateTerm(language, 'Track growth or reduction timeline with interactive trend curves')}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar py-1">
                  {BODY_MARKERS.map(m => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedProgressPart(m.id)}
                      className={`px-3 py-1 rounded-xl text-xs font-bold whitespace-nowrap transition-all border cursor-pointer ${
                        selectedProgressPart === m.id
                          ? 'bg-blue-600 text-white border-blue-500 shadow-md shadow-blue-500/30'
                          : 'bg-[#0D1527] text-blue-300/70 border-blue-900/40 hover:text-white'
                      }`}
                    >
                      {translateTerm(language, m.name)}
                    </button>
                  ))}
                </div>
              </div>

              {progressData ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-2xl bg-[#0D1527] border border-blue-900/40 text-center">
                      <span className="text-[11px] text-slate-400 font-medium block">
                        {translateTerm(language, 'Starting Measurement')}
                      </span>
                      <span className="text-lg font-black text-white mt-0.5 block">
                        {progressData.starting.value} {progressData.unit}
                      </span>
                      <span className="text-[10px] text-blue-400/80 block mt-0.5">
                        {progressData.starting.date}
                      </span>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-[#0D1527] border border-blue-900/40 text-center">
                      <span className="text-[11px] text-blue-300 font-medium block">
                        {translateTerm(language, 'Current Measurement')}
                      </span>
                      <span className="text-lg font-black text-white mt-0.5 block">
                        {progressData.current.value} {progressData.unit}
                      </span>
                      <span className="text-[10px] text-blue-400/80 block mt-0.5">
                        {progressData.current.date}
                      </span>
                    </div>

                    <div className="p-3.5 rounded-2xl bg-[#0D1527] border border-blue-900/40 text-center">
                      <span className="text-[11px] text-slate-400 font-medium block">
                        {translateTerm(language, 'Total Change')}
                      </span>
                      <span className={`text-lg font-black mt-0.5 flex items-center justify-center gap-1 ${
                        progressData.totalChange > 0 
                          ? 'text-emerald-400' 
                          : progressData.totalChange < 0 
                          ? 'text-red-400' 
                          : 'text-slate-300'
                      }`}>
                        {progressData.totalChange > 0 ? (
                          <TrendingUp className="w-5 h-5 stroke-[2.5]" />
                        ) : progressData.totalChange < 0 ? (
                          <TrendingDown className="w-5 h-5 stroke-[2.5]" />
                        ) : (
                          <Minus className="w-4 h-4" />
                        )}
                        <span>{progressData.totalChange > 0 ? `+${progressData.totalChange}` : progressData.totalChange} {progressData.unit}</span>
                      </span>
                      <span className="text-[10px] text-slate-400 block mt-0.5">
                        {progressData.points.length} {translateTerm(language, 'recorded entries')}
                      </span>
                    </div>
                  </div>

                  {/* SVG Chart */}
                  <div className="p-5 rounded-3xl bg-[#0D1527] border border-blue-900/40 shadow-xl space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-blue-300 uppercase tracking-wider">
                        {translateTerm(language, BODY_MARKERS.find(m => m.id === selectedProgressPart)?.name || selectedProgressPart)} {translateTerm(language, 'Timeline Curve')}
                      </span>
                      <span className="text-xs text-slate-400">
                        {translateTerm(language, 'Scale')}: {progressData.unit}
                      </span>
                    </div>

                    <div className="w-full h-56 sm:h-64 relative pt-2">
                      <svg className="w-full h-full overflow-visible" viewBox="0 0 600 200" preserveAspectRatio="none">
                        <defs>
                          <linearGradient id="chartGradient2" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.45" />
                            <stop offset="100%" stopColor="#3B82F6" stopOpacity="0.0" />
                          </linearGradient>
                        </defs>

                        {[0, 0.25, 0.5, 0.75, 1].map((pct, i) => (
                          <line
                            key={i}
                            x1="30"
                            y1={20 + pct * 150}
                            x2="590"
                            y2={20 + pct * 150}
                            stroke="#1E293B"
                            strokeDasharray="4 4"
                            strokeWidth="1"
                          />
                        ))}

                        {(() => {
                          const pts = progressData.points;
                          const min = progressData.minVal - 0.5;
                          const max = progressData.maxVal + 0.5;
                          const range = Math.max(max - min, 1);

                          const coords = pts.map((p, idx) => {
                            const x = pts.length === 1 
                              ? 310 
                              : 40 + (idx / (pts.length - 1)) * 540;
                            const y = 170 - ((p.value - min) / range) * 140;
                            return { x, y, point: p };
                          });

                          const linePath = coords.reduce((acc, c, idx) => {
                            return `${acc} ${idx === 0 ? 'M' : 'L'} ${c.x} ${c.y}`;
                          }, '');

                          const areaPath = pts.length > 1
                            ? `${linePath} L ${coords[coords.length - 1].x} 180 L ${coords[0].x} 180 Z`
                            : '';

                          return (
                            <>
                              {areaPath && <path d={areaPath} fill="url(#chartGradient2)" />}
                              <path
                                d={linePath}
                                fill="none"
                                stroke="#38BDF8"
                                strokeWidth="3"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                              {coords.map((c, i) => (
                                <g key={i} className="cursor-pointer group">
                                  <circle
                                    cx={c.x}
                                    cy={c.y}
                                    r="5"
                                    className="fill-cyan-400 stroke-white stroke-2 group-hover:r-7 transition-all"
                                  />
                                  <text
                                    x={c.x}
                                    y={c.y - 10}
                                    textAnchor="middle"
                                    className="fill-white text-[10px] font-bold"
                                  >
                                    {c.point.value}
                                  </text>
                                  <text
                                    x={c.x}
                                    y={195}
                                    textAnchor="middle"
                                    className="fill-slate-400 text-[9px] font-medium"
                                  >
                                    {c.point.date.slice(5)}
                                  </text>
                                </g>
                              ))}
                            </>
                          );
                        })()}
                      </svg>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-8 rounded-3xl bg-[#0D1527] border border-blue-900/40 text-center">
                  <p className="text-sm font-bold text-white">
                    {translateTerm(language, 'No measurement entries for')} {BODY_MARKERS.find(m => m.id === selectedProgressPart)?.name}
                  </p>
                  <p className="text-xs text-blue-300/70 mt-1">
                    {translateTerm(language, 'Switch to the 360° Visualizer tab to add measurements for this body part.')}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ================================================================= */}
        {/* ADD / EDIT MEASUREMENT POPUP MODAL                                */}
        {/* ================================================================= */}
        {popupMarker && (
          <div 
            className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-150"
            onClick={(e) => {
              e.stopPropagation();
              setPopupMarker(null);
            }}
          >
            <div 
              className="w-full max-w-md rounded-3xl bg-[#0D1527] border border-blue-500/50 shadow-2xl p-5 sm:p-6 text-white space-y-4 animate-in zoom-in-95 duration-150"
              onClick={e => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-blue-900/40 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center">
                    <Ruler className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-[10px] text-blue-400 font-bold uppercase tracking-wider block">
                      {editingRecord ? translateTerm(language, 'Edit Measurement') : translateTerm(language, 'Add Measurement')}
                    </span>
                    <h4 className="text-lg font-bold text-white leading-tight">
                      Body Part: <span className="text-cyan-400">{translateTerm(language, popupMarker.name)}</span>
                    </h4>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setPopupMarker(null)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSaveMeasurement} className="space-y-4">
                {/* Measurement Value */}
                <div>
                  <label className="block text-xs font-bold text-blue-200 mb-1.5">
                    {translateTerm(language, 'Measurement Value')}:
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const cur = parseFloat(inputValue) || 0;
                        setInputValue(Math.max(0, Math.round((cur - 0.5) * 10) / 10).toString());
                      }}
                      className="w-10 h-10 rounded-xl bg-[#090E1A] hover:bg-[#16233E] active:scale-95 text-blue-300 font-bold text-lg border border-blue-900/40 flex items-center justify-center transition-all cursor-pointer shrink-0"
                    >
                      -
                    </button>

                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      autoFocus
                      required
                      value={inputValue}
                      onChange={e => setInputValue(e.target.value)}
                      placeholder="0.0"
                      className="flex-1 h-10 px-4 rounded-xl bg-[#090E1A] border border-blue-900/50 focus:border-cyan-400 text-white font-bold text-center text-base focus:outline-none transition-all"
                    />

                    <button
                      type="button"
                      onClick={() => {
                        const cur = parseFloat(inputValue) || 0;
                        setInputValue(((Math.round((cur + 0.5) * 10) / 10)).toString());
                      }}
                      className="w-10 h-10 rounded-xl bg-[#090E1A] hover:bg-[#16233E] active:scale-95 text-blue-300 font-bold text-lg border border-blue-900/40 flex items-center justify-center transition-all cursor-pointer shrink-0"
                    >
                      +
                    </button>
                  </div>
                </div>

                {/* Unit Selector */}
                <div>
                  <label className="block text-xs font-bold text-blue-200 mb-1.5">
                    {translateTerm(language, 'Unit')}:
                  </label>
                  <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[#090E1A] border border-blue-900/40 text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => setInputUnit('inches')}
                      className={`py-2 rounded-xl transition-all cursor-pointer ${
                        inputUnit === 'inches'
                          ? 'bg-blue-600 text-white shadow-md'
                          : 'text-blue-300/70 hover:text-white'
                      }`}
                    >
                      {translateTerm(language, 'Inches (in)')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setInputUnit('cm')}
                      className={`py-2 rounded-xl transition-all cursor-pointer ${
                        inputUnit === 'cm'
                          ? 'bg-blue-600 text-white shadow-md'
                          : 'text-blue-300/70 hover:text-white'
                      }`}
                    >
                      {translateTerm(language, 'Centimeters (cm)')}
                    </button>
                  </div>
                </div>

                {/* Date Picker */}
                <div>
                  <label className="block text-xs font-bold text-blue-200 mb-1.5">
                    {translateTerm(language, 'Measurement Date')}:
                  </label>
                  <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#090E1A] border border-blue-900/50 text-white text-xs">
                    <Calendar className={`w-4 h-4 shrink-0 ${isDark ? 'text-blue-400' : 'text-blue-600'}`} />
                    <input
                      type="date"
                      required
                      value={inputDate}
                      onChange={e => setInputDate(e.target.value)}
                      className="w-full bg-transparent text-white font-semibold focus:outline-none cursor-pointer"
                    />
                  </div>
                </div>

                {inputError && (
                  <p className="text-xs text-red-400 font-semibold">{inputError}</p>
                )}

                {/* Action Buttons */}
                <div className="flex gap-2.5 pt-2 border-t border-blue-900/30">
                  <button
                    type="button"
                    onClick={() => setPopupMarker(null)}
                    className="flex-1 py-2.5 rounded-xl bg-[#090E1A] hover:bg-[#16233E] text-blue-200 font-bold text-xs border border-blue-900/40 transition-all cursor-pointer"
                  >
                    {translateTerm(language, 'Cancel')}
                  </button>
                  <button
                    type="submit"
                    className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-500 hover:to-cyan-500 text-white font-bold text-xs shadow-lg shadow-cyan-600/30 active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                    <span>{translateTerm(language, 'Save Measurement')}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {pendingDeleteId && (
          <div
            className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-150"
            onClick={(e) => {
              e.stopPropagation();
              setPendingDeleteId(null);
            }}
          >
            <div
              className="w-full max-w-sm rounded-3xl bg-[#0D1527] border border-red-500/40 shadow-2xl p-5 text-white space-y-4 animate-in zoom-in-95 duration-150"
              onClick={e => e.stopPropagation()}
            >
              <h4 className="text-base font-bold text-white">
                {translateTerm(language, 'Delete Measurement')}
              </h4>
              <p className="text-xs text-slate-300">
                {translateTerm(language, 'Are you sure you want to delete this measurement?')}
              </p>
              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setPendingDeleteId(null)}
                  className="flex-1 py-2.5 rounded-xl bg-[#090E1A] hover:bg-[#16233E] text-blue-200 font-bold text-xs border border-blue-900/40 transition-all cursor-pointer"
                >
                  {translateTerm(language, 'Cancel')}
                </button>
                <button
                  type="button"
                  onClick={confirmDeleteRecord}
                  className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs shadow-lg shadow-red-600/30 transition-all cursor-pointer"
                >
                  {translateTerm(language, 'Delete')}
                </button>
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
