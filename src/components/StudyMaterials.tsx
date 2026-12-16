import React, { useState } from 'react';
import { ChevronLeft, Plus, Folder, FileText, Upload, Trash2, Download, X, Eye, Share2, MoreVertical } from 'lucide-react';
import { translateTerm } from '../translations';

interface StudyMaterialsProps {
  isDark: boolean;
  language: string;
  onBack: () => void;
}

interface NoteFile {
  id: string;
  name: string;
  url: string;
  type: string;
  size: number;
  uploadedAt: number;
}

interface Module {
  id: string;
  name: string;
  files: NoteFile[];
}

interface Subject {
  id: string;
  name: string;
  modules: Module[];
  files?: NoteFile[];
}

export function StudyMaterials({ isDark, language, onBack }: StudyMaterialsProps) {
  const [subjects, setSubjects] = useState<Subject[]>(() => {
    try {
      const saved = localStorage.getItem('study_materials');
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  
  const [activeSubjectId, setActiveSubjectId] = useState<string | null>(null);
  const [activeModuleId, setActiveModuleId] = useState<string | null>(null);

  const [viewingFile, setViewingFile] = useState<NoteFile | null>(null);
  const [activeActionMenuId, setActiveActionMenuId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    message: string;
    onConfirm: () => void;
  } | null>(null);

  // Close menu when clicking outside
  React.useEffect(() => {
    const handleClickOutside = () => setActiveActionMenuId(null);
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

  const [showAddSubject, setShowAddSubject] = useState(false);
  const [newSubjectName, setNewSubjectName] = useState('');

  const [showAddModule, setShowAddModule] = useState(false);
  const [newModuleName, setNewModuleName] = useState('');

  const saveSubjects = (newSubjects: Subject[]) => {
    setSubjects(newSubjects);
    localStorage.setItem('study_materials', JSON.stringify(newSubjects));
  };

  const handleAddSubject = () => {
    if (!newSubjectName.trim()) return;
    const newSubject: Subject = {
      id: Date.now().toString(),
      name: newSubjectName.trim(),
      modules: []
    };
    saveSubjects([...subjects, newSubject]);
    setNewSubjectName('');
    setShowAddSubject(false);
  };

  const handleDeleteSubject = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setConfirmAction({
      message: translateTerm(language, 'Are you sure you want to delete this subject and all its materials?'),
      onConfirm: () => {
        const updated = subjects.filter(s => s.id !== id);
        saveSubjects(updated);
        if (activeSubjectId === id) setActiveSubjectId(null);
      },
    });
  };

  const handleAddModule = () => {
    if (!newModuleName.trim() || !activeSubjectId) return;
    const updated = subjects.map(s => {
      if (s.id === activeSubjectId) {
        return {
          ...s,
          modules: [...s.modules, {
            id: Date.now().toString(),
            name: newModuleName.trim(),
            files: []
          }]
        };
      }
      return s;
    });
    saveSubjects(updated);
    setNewModuleName('');
    setShowAddModule(false);
  };

  const handleDeleteModule = (e: React.MouseEvent, subjectId: string, moduleId: string) => {
    e.stopPropagation();
    setConfirmAction({
      message: translateTerm(language, 'Are you sure you want to delete this module?'),
      onConfirm: () => {
        const updated = subjects.map(s => {
          if (s.id === subjectId) {
            return {
              ...s,
              modules: s.modules.filter(m => m.id !== moduleId)
            };
          }
          return s;
        });
        saveSubjects(updated);
        if (activeModuleId === moduleId) setActiveModuleId(null);
      },
    });
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, subjectId: string, moduleId: string) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      setNotice(translateTerm(language, 'File size must be less than 5MB for local storage'));
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const base64Str = reader.result as string;
      const newFile: NoteFile = {
        id: Date.now().toString(),
        name: file.name,
        url: base64Str,
        type: file.type,
        size: file.size,
        uploadedAt: Date.now()
      };

      const updated = subjects.map(s => {
        if (s.id === subjectId) {
          return {
            ...s,
            modules: s.modules.map(m => {
              if (m.id === moduleId) {
                return { ...m, files: [...m.files, newFile] };
              }
              return m;
            })
          };
        }
        return s;
      });
      saveSubjects(updated);
    };
    reader.readAsDataURL(file);
  };

  const handleSubjectFileUpload = (e: React.ChangeEvent<HTMLInputElement>, subjectId: string) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      setNotice(translateTerm(language, 'File size must be less than 5MB for local storage'));
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const base64Str = reader.result as string;
      const newFile: NoteFile = {
        id: Date.now().toString(),
        name: file.name,
        url: base64Str,
        type: file.type,
        size: file.size,
        uploadedAt: Date.now()
      };

      const updated = subjects.map(s => {
        if (s.id === subjectId) {
          return {
            ...s,
            files: [...(s.files || []), newFile]
          };
        }
        return s;
      });
      saveSubjects(updated);
    };
    reader.readAsDataURL(file);
  };

  const handleDeleteSubjectFile = (subjectId: string, fileId: string) => {
    setConfirmAction({
      message: translateTerm(language, 'Delete this file?'),
      onConfirm: () => {
        const updated = subjects.map(s => {
          if (s.id === subjectId) {
            return {
              ...s,
              files: (s.files || []).filter(f => f.id !== fileId)
            };
          }
          return s;
        });
        saveSubjects(updated);
      },
    });
  };

  const getBlobUrl = (dataUrl: string) => {
    const byteString = atob(dataUrl.split(',')[1]);
    const mimeString = dataUrl.split(',')[0].split(':')[1].split(';')[0];
    const ab = new ArrayBuffer(byteString.length);
    const ia = new Uint8Array(ab);
    for (let i = 0; i < byteString.length; i++) {
      ia[i] = byteString.charCodeAt(i);
    }
    const blob = new Blob([ab], { type: mimeString });
    return URL.createObjectURL(blob);
  };

  const handleFileClick = (file: NoteFile) => {
    if (file.type.startsWith('image/')) {
      setViewingFile(file);
    } else {
      try {
        const blobUrl = getBlobUrl(file.url);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
      } catch (err) {
        console.error('Error opening file:', err);
      }
    }
  };

  const handleDownloadFile = (e: React.MouseEvent, file: NoteFile) => {
    e.stopPropagation();
    try {
      const blobUrl = getBlobUrl(file.url);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
    } catch (err) {
      console.error('Error downloading file:', err);
    }
  };

  const handleShareButton = async (e: React.MouseEvent, file: NoteFile) => {
    e.stopPropagation();
    try {
      const byteString = atob(file.url.split(',')[1]);
      const mimeString = file.url.split(',')[0].split(':')[1].split(';')[0];
      const ab = new ArrayBuffer(byteString.length);
      const ia = new Uint8Array(ab);
      for (let i = 0; i < byteString.length; i++) {
        ia[i] = byteString.charCodeAt(i);
      }
      const blob = new Blob([ab], { type: mimeString });
      
      if (navigator.canShare) {
        const fileObj = new File([blob], file.name, { type: file.type });
        if (navigator.canShare({ files: [fileObj] })) {
          await navigator.share({
            files: [fileObj],
            title: file.name
          });
          return;
        }
      }
      setNotice(translateTerm(language, 'Sharing files is not fully supported on this browser.'));
    } catch (err) {
      console.error('Error sharing:', err);
    }
  };

  const handleDeleteFile = (subjectId: string, moduleId: string, fileId: string) => {
    setConfirmAction({
      message: translateTerm(language, 'Delete this file?'),
      onConfirm: () => {
        const updated = subjects.map(s => {
          if (s.id === subjectId) {
            return {
              ...s,
              modules: s.modules.map(m => {
                if (m.id === moduleId) {
                  return { ...m, files: m.files.filter(f => f.id !== fileId) };
                }
                return m;
              })
            };
          }
          return s;
        });
        saveSubjects(updated);
      },
    });
  };

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return bytes + ' B';
    else if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
    else return (bytes / 1048576).toFixed(1) + ' MB';
  };

  return (
    <div className={`app-root-canvas absolute inset-0 z-20 flex flex-col ${isDark ? 'bg-[#0B1120] text-neutral-200' : 'bg-neutral-50 text-neutral-800'}`}>
      <div className={`wt-topbar flex items-center gap-3 p-4 border-b ${isDark ? 'border-neutral-800 bg-[#0B1120]' : 'border-neutral-200 bg-white'}`}>
        <button
          onClick={onBack}
          className={`p-2 rounded-full transition-colors ${isDark ? 'hover:bg-neutral-800' : 'hover:bg-neutral-100'}`}
          title={translateTerm(language, 'Back')}
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <h2 className="text-xl font-bold flex-1">
          {activeModuleId && activeSubjectId ? (
            subjects.find(s => s.id === activeSubjectId)?.modules.find(m => m.id === activeModuleId)?.name || translateTerm(language, 'Module')
          ) : activeSubjectId ? (
            subjects.find(s => s.id === activeSubjectId)?.name || translateTerm(language, 'Subject')
          ) : (
            translateTerm(language, 'Study Materials')
          )}
        </h2>
        {activeModuleId ? (
          <button
            onClick={() => {
               document.getElementById(`file-upload-${activeModuleId}`)?.click();
            }}
            className={`p-2 rounded-full ${isDark ? 'bg-blue-500 text-white hover:bg-blue-600' : 'bg-blue-500 text-white hover:bg-blue-600'} transition-colors`}
            title={translateTerm(language, 'Upload')}
          >
            <Upload className="w-5 h-5" />
          </button>
        ) : activeSubjectId ? (
          <div className="flex gap-2">
            <button
              onClick={() => {
                 document.getElementById(`file-upload-subject-${activeSubjectId}`)?.click();
              }}
              className={`p-2 rounded-full ${isDark ? 'bg-blue-500 text-white hover:bg-blue-600' : 'bg-blue-500 text-white hover:bg-blue-600'} transition-colors`}
              title={translateTerm(language, 'Upload')}
            >
              <Upload className="w-5 h-5" />
            </button>
            <button
              onClick={() => setShowAddModule(true)}
              className={`p-2 rounded-full ${isDark ? 'bg-blue-500 text-white hover:bg-blue-600' : 'bg-blue-500 text-white hover:bg-blue-600'} transition-colors`}
              title={translateTerm(language, 'Add Module')}
            >
              <Plus className="w-5 h-5" />
            </button>
          </div>
        ) : (
          <button
            onClick={() => setShowAddSubject(true)}
            className={`p-2 rounded-full ${isDark ? 'bg-blue-500 text-white hover:bg-blue-600' : 'bg-blue-500 text-white hover:bg-blue-600'} transition-colors`}
            title={translateTerm(language, 'Add Subject')}
          >
            <Plus className="w-5 h-5" />
          </button>
        )}
      </div>

      {notice && (
        <div className="mx-4 mt-3 flex items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/15 px-4 py-2.5 text-sm text-amber-200">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="rounded-lg p-1 hover:bg-white/10 transition-colors cursor-pointer"
            title={translateTerm(language, 'Close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {activeModuleId && activeSubjectId ? (
          // Render Files
          <div className="space-y-3 max-w-2xl mx-auto">
            {subjects.find(s => s.id === activeSubjectId)?.modules.find(m => m.id === activeModuleId)?.files.length === 0 ? (
              <div className="text-center py-12">
                <FileText className={`w-12 h-12 mx-auto mb-3 opacity-20`} />
                <p className="opacity-50">{translateTerm(language, 'No files in this module yet.')}</p>
                <p className="text-sm opacity-50 mt-1">{translateTerm(language, 'Click the upload button to add notes.')}</p>
              </div>
            ) : (
              subjects.find(s => s.id === activeSubjectId)?.modules.find(m => m.id === activeModuleId)?.files.map(file => (
                <div key={file.id} className={`flex items-center justify-between p-4 rounded-xl ${isDark ? 'bg-neutral-800/50' : 'bg-white shadow-sm'}`}>
                  <div 
                    className="flex items-center gap-3 overflow-hidden cursor-pointer flex-1"
                    onClick={() => handleFileClick(file)}
                  >
                    <div className={`p-3 rounded-lg flex-shrink-0 ${isDark ? 'bg-blue-500/15 text-blue-400' : 'bg-blue-50 text-blue-600'}`}>
                      <FileText className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-medium truncate hover:underline">{file.name}</p>
                      <p className="text-xs opacity-50">{formatSize(file.size)} • {new Date(file.uploadedAt).toLocaleDateString()}</p>
                    </div>
                  </div>
                  <div className="relative flex items-center flex-shrink-0 ml-2">
                    <button
                      onClick={(e) => { e.stopPropagation(); setActiveActionMenuId(activeActionMenuId === file.id ? null : file.id); }}
                      className={`p-2 rounded-full transition-colors ${isDark ? 'hover:bg-neutral-700' : 'hover:bg-neutral-100'}`}
                    >
                      <MoreVertical className="w-5 h-5 opacity-70 hover:opacity-100" />
                    </button>
                    {activeActionMenuId === file.id && (
                      <div className={`absolute right-0 top-full mt-1 w-48 rounded-xl shadow-lg border z-50 overflow-hidden ${isDark ? 'bg-neutral-800 border-neutral-700' : 'bg-white border-neutral-200'} animate-in fade-in zoom-in-95 duration-100`}>
                        <button
                          onClick={(e) => { e.stopPropagation(); setActiveActionMenuId(null); handleShareButton(e, file); }}
                          className={`w-full flex items-center gap-3 px-4 py-3 text-sm transition-colors ${isDark ? 'hover:bg-neutral-700' : 'hover:bg-neutral-50'}`}
                        >
                          <Share2 className="w-4 h-4 opacity-70" />
                          <span>{translateTerm(language, 'Share')}</span>
                        </button>
                        <button 
                          onClick={(e) => { e.stopPropagation(); setActiveActionMenuId(null); handleDownloadFile(e, file); }}
                          className={`w-full flex items-center gap-3 px-4 py-3 text-sm transition-colors ${isDark ? 'hover:bg-neutral-700' : 'hover:bg-neutral-50'}`}
                        >
                          <Download className="w-4 h-4 opacity-70" />
                          <span>{translateTerm(language, 'Download')}</span>
                        </button>
                        <div className={`h-px w-full ${isDark ? 'bg-neutral-700' : 'bg-neutral-200'}`} />
                        <button 
                          onClick={(e) => { e.stopPropagation(); setActiveActionMenuId(null); handleDeleteFile(activeSubjectId, activeModuleId, file.id); }}
                          className={`w-full flex items-center gap-3 px-4 py-3 text-sm text-red-500 transition-colors ${isDark ? 'hover:bg-neutral-700' : 'hover:bg-neutral-50'}`}
                        >
                          <Trash2 className="w-4 h-4 opacity-70" />
                          <span>{translateTerm(language, 'Delete')}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
            <input 
              id={`file-upload-${activeModuleId}`}
              type="file"
              className="hidden"
              onChange={(e) => handleFileUpload(e, activeSubjectId, activeModuleId)}
            />
          </div>
        ) : activeSubjectId ? (
          // Render Modules
          <div className="space-y-3 max-w-2xl mx-auto">
            {subjects.find(s => s.id === activeSubjectId)?.modules.length === 0 && (!subjects.find(s => s.id === activeSubjectId)?.files || subjects.find(s => s.id === activeSubjectId)?.files?.length === 0) ? (
              <div className="text-center py-12">
                <Folder className={`w-12 h-12 mx-auto mb-3 opacity-20`} />
                <p className="opacity-50">{translateTerm(language, 'Nothing here yet.')}</p>
                <p className="text-sm opacity-50 mt-1">{translateTerm(language, 'Create a module or start adding notes.')}</p>
              </div>
            ) : (
              <>
                {subjects.find(s => s.id === activeSubjectId)?.modules.map(module => (
                  <div
                    key={module.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setActiveModuleId(module.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setActiveModuleId(module.id);
                      }
                    }}
                    className={`w-full flex items-center justify-between p-4 rounded-xl transition-all cursor-pointer ${isDark ? 'bg-neutral-800/80 hover:bg-neutral-800' : 'bg-white hover:bg-neutral-50 shadow-sm'}`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`p-2.5 rounded-lg flex-shrink-0 ${isDark ? 'bg-blue-500/20 text-blue-400' : 'bg-blue-100 text-blue-600'}`}>
                        <Folder className="w-6 h-6" />
                      </div>
                      <div className="text-left">
                        <p className="font-semibold text-lg">{module.name}</p>
                        <p className="text-sm opacity-60">{module.files.length} {translateTerm(language, 'files')}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteModule(e, activeSubjectId, module.id)}
                      className="p-2 -mr-2 rounded-full hover:bg-red-500/10 text-red-500/50 hover:text-red-500 transition-colors cursor-pointer"
                      title={translateTerm(language, 'Delete')}
                    >
                      <Trash2 className="w-5 h-5" />
                    </button>
                  </div>
                ))}
                
                {subjects.find(s => s.id === activeSubjectId)?.files?.map(file => (
                  <div key={file.id} className={`flex items-center justify-between p-4 rounded-xl ${isDark ? 'bg-neutral-800/50' : 'bg-white shadow-sm'}`}>
                    <div 
                      className="flex items-center gap-3 overflow-hidden cursor-pointer flex-1"
                      onClick={() => handleFileClick(file)}
                    >
                      <div className={`p-3 rounded-lg flex-shrink-0 ${isDark ? 'bg-blue-500/15 text-blue-400' : 'bg-blue-50 text-blue-600'}`}>
                        <FileText className="w-6 h-6" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium truncate hover:underline">{file.name}</p>
                        <p className="text-xs opacity-50">{formatSize(file.size)} • {new Date(file.uploadedAt).toLocaleDateString()}</p>
                      </div>
                    </div>
                    <div className="relative flex items-center flex-shrink-0 ml-2">
                      <button
                        onClick={(e) => { e.stopPropagation(); setActiveActionMenuId(activeActionMenuId === file.id ? null : file.id); }}
                        className={`p-2 rounded-full transition-colors ${isDark ? 'hover:bg-neutral-700' : 'hover:bg-neutral-100'}`}
                      >
                        <MoreVertical className="w-5 h-5 opacity-70 hover:opacity-100" />
                      </button>
                      {activeActionMenuId === file.id && (
                        <div className={`absolute right-0 top-full mt-1 w-48 rounded-xl shadow-lg border z-50 overflow-hidden ${isDark ? 'bg-neutral-800 border-neutral-700' : 'bg-white border-neutral-200'} animate-in fade-in zoom-in-95 duration-100`}>
                          <button
                            onClick={(e) => { e.stopPropagation(); setActiveActionMenuId(null); handleShareButton(e, file); }}
                            className={`w-full flex items-center gap-3 px-4 py-3 text-sm transition-colors ${isDark ? 'hover:bg-neutral-700' : 'hover:bg-neutral-50'}`}
                          >
                            <Share2 className="w-4 h-4 opacity-70" />
                            <span>{translateTerm(language, 'Share')}</span>
                          </button>
                          <button 
                            onClick={(e) => { e.stopPropagation(); setActiveActionMenuId(null); handleDownloadFile(e, file); }}
                            className={`w-full flex items-center gap-3 px-4 py-3 text-sm transition-colors ${isDark ? 'hover:bg-neutral-700' : 'hover:bg-neutral-50'}`}
                          >
                            <Download className="w-4 h-4 opacity-70" />
                            <span>{translateTerm(language, 'Download')}</span>
                          </button>
                          <div className={`h-px w-full ${isDark ? 'bg-neutral-700' : 'bg-neutral-200'}`} />
                          <button 
                            onClick={(e) => { e.stopPropagation(); setActiveActionMenuId(null); handleDeleteSubjectFile(activeSubjectId, file.id); }}
                            className={`w-full flex items-center gap-3 px-4 py-3 text-sm text-red-500 transition-colors ${isDark ? 'hover:bg-neutral-700' : 'hover:bg-neutral-50'}`}
                          >
                            <Trash2 className="w-4 h-4 opacity-70" />
                            <span>{translateTerm(language, 'Delete')}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </>
            )}
            <input 
              id={`file-upload-subject-${activeSubjectId}`}
              type="file"
              className="hidden"
              onChange={(e) => handleSubjectFileUpload(e, activeSubjectId)}
            />
          </div>
        ) : (
          // Render Subjects
          <div className="space-y-3 max-w-2xl mx-auto">
            {subjects.length === 0 ? (
              <div className="text-center py-12">
                <Folder className={`w-12 h-12 mx-auto mb-3 opacity-20`} />
                <p className="opacity-50">{translateTerm(language, 'Your study materials are empty.')}</p>
                <p className="text-sm opacity-50 mt-1">{translateTerm(language, 'Add a subject to get started.')}</p>
              </div>
            ) : (
              subjects.map(subject => (
                <div
                  key={subject.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setActiveSubjectId(subject.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setActiveSubjectId(subject.id);
                    }
                  }}
                  className={`w-full flex items-center justify-between p-4 rounded-xl transition-all cursor-pointer ${isDark ? 'bg-neutral-800/80 hover:bg-neutral-800' : 'bg-white hover:bg-neutral-50 shadow-sm'}`}
                >
                  <div className="flex items-center gap-4">
                    <div className={`w-12 h-12 rounded-full overflow-hidden flex items-center justify-center font-bold text-xl shadow-inner ${isDark ? 'bg-neutral-800 text-white' : 'bg-neutral-200 text-black'}`}>
                      {subject.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="text-left">
                      <p className="font-bold text-lg">{subject.name}</p>
                      <p className="text-sm opacity-60">{subject.modules.length} {translateTerm(language, 'modules')}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => handleDeleteSubject(e, subject.id)}
                    className="p-2 -mr-2 rounded-full hover:bg-red-500/10 text-red-500/50 hover:text-red-500 transition-colors cursor-pointer"
                    title={translateTerm(language, 'Delete')}
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Add Subject Modal */}
      {showAddSubject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 backdrop-blur-md p-4 animate-in fade-in duration-200">
          <div className={`w-full max-w-sm rounded-2xl p-5 ${isDark ? 'bg-neutral-900 border border-neutral-800' : 'bg-white'}`}>
            <h3 className="font-bold mb-4">{translateTerm(language, 'Add Subject')}</h3>
            <input
              type="text"
              autoFocus
              value={newSubjectName}
              onChange={e => setNewSubjectName(e.target.value)}
              placeholder="e.g. Mathematics"
              className={`w-full p-3 rounded-xl mb-4 ${isDark ? 'bg-neutral-800 text-white placeholder-neutral-500' : 'bg-neutral-100 text-neutral-900 placeholder-neutral-400'} outline-none focus:ring-2 focus:ring-neutral-500`}
            />
            <div className="flex gap-3">
              <button onClick={() => setShowAddSubject(false)} className={`flex-1 py-2.5 rounded-xl font-medium ${isDark ? 'bg-neutral-800 text-white' : 'bg-neutral-200 text-neutral-800'}`}>
                {translateTerm(language, 'Cancel')}
              </button>
              <button onClick={handleAddSubject} className={`flex-1 py-2.5 rounded-xl font-medium ${isDark ? 'bg-blue-500 text-white hover:bg-blue-600' : 'bg-blue-500 text-white hover:bg-blue-600'}`}>
                {translateTerm(language, 'Add')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Module Modal */}
      {showAddModule && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 backdrop-blur-md p-4 animate-in fade-in duration-200">
          <div className={`w-full max-w-sm rounded-2xl p-5 ${isDark ? 'bg-neutral-900 border border-neutral-800' : 'bg-white'}`}>
            <h3 className="font-bold mb-4">{translateTerm(language, 'Add Module')}</h3>
            <input
              type="text"
              autoFocus
              value={newModuleName}
              onChange={e => setNewModuleName(e.target.value)}
              placeholder="e.g. Chapter 1: Introduction"
              className={`w-full p-3 rounded-xl mb-4 ${isDark ? 'bg-neutral-800 text-white placeholder-neutral-500' : 'bg-neutral-100 text-neutral-900 placeholder-neutral-400'} outline-none focus:ring-2 focus:ring-neutral-500`}
            />
            <div className="flex gap-3">
              <button onClick={() => setShowAddModule(false)} className={`flex-1 py-2.5 rounded-xl font-medium ${isDark ? 'bg-neutral-800 text-white' : 'bg-neutral-200 text-neutral-800'}`}>
                {translateTerm(language, 'Cancel')}
              </button>
              <button onClick={handleAddModule} className={`flex-1 py-2.5 rounded-xl font-medium ${isDark ? 'bg-blue-500 text-white hover:bg-blue-600' : 'bg-blue-500 text-white hover:bg-blue-600'}`}>
                {translateTerm(language, 'Add')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Viewer Modal */}
      {viewingFile && (
        <div className="fixed inset-0 z-[60] flex flex-col bg-black/60 backdrop-blur-md p-4 animate-in fade-in duration-200">
          <div className="flex justify-between items-center mb-4 text-white">
            <h3 className="font-medium truncate px-2">{viewingFile.name}</h3>
            <button onClick={() => setViewingFile(null)} className="p-2 hover:bg-white/10 rounded-full transition-colors cursor-pointer">
              <X className="w-6 h-6" />
            </button>
          </div>
          <div className="flex-1 flex items-center justify-center overflow-hidden">
            {viewingFile.type.startsWith('image/') ? (
              <img src={viewingFile.url} alt={viewingFile.name} className="max-w-full max-h-full object-contain" />
            ) : viewingFile.type === 'application/pdf' ? (
               <iframe src={viewingFile.url} className="w-full h-full bg-white rounded-xl border-0" />
            ) : null}
          </div>
        </div>
      )}
      {/* Confirmation Modal */}
      {confirmAction && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 backdrop-blur-md p-4 animate-in fade-in duration-150"
          onClick={() => setConfirmAction(null)}
        >
          <div
            className={`w-full max-w-sm rounded-2xl p-5 shadow-2xl ${isDark ? 'bg-neutral-900 border border-neutral-800 text-white' : 'bg-white text-neutral-900'}`}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-bold text-base mb-2">{translateTerm(language, 'Confirm Action')}</h3>
            <p className={`text-sm mb-5 ${isDark ? 'text-neutral-300' : 'text-neutral-600'}`}>
              {confirmAction.message}
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className={`flex-1 py-2.5 rounded-xl font-medium cursor-pointer ${isDark ? 'bg-neutral-800 text-white hover:bg-neutral-700' : 'bg-neutral-200 text-neutral-800 hover:bg-neutral-300'}`}
              >
                {translateTerm(language, 'Cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const fn = confirmAction.onConfirm;
                  setConfirmAction(null);
                  fn();
                }}
                className="flex-1 py-2.5 rounded-xl font-medium bg-red-600 text-white hover:bg-red-500 cursor-pointer"
              >
                {translateTerm(language, 'Delete')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
