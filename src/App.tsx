/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import { BookOpen, CheckCircle2, XCircle, AlertCircle, Tag, Clock, Microscope, Atom, Beaker, BookA, Languages, Globe, ChevronRight, Layers, Camera, Loader2, Mic, Square, Trash2, Plus, Pencil, Check, X, Image as ImageIcon, MoreVertical, Video, Heart, ChevronDown, Star, LogOut, LogIn } from 'lucide-react';
import { GoogleGenAI, Type } from '@google/genai';
import { auth, db, signInWithGoogle, logout } from './firebase';
import { onAuthStateChanged, User, createUserWithEmailAndPassword, signInWithEmailAndPassword } from 'firebase/auth';
import { collection, doc, setDoc, getDoc, getDocs, updateDoc, deleteDoc, onSnapshot, query, where, serverTimestamp } from 'firebase/firestore';
import heic2any from 'heic2any';

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string;
    email?: string | null;
    emailVerified?: boolean;
    isAnonymous?: boolean;
    tenantId?: string | null;
    providerInfo?: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

const getSubjectIcon = (subject: string, size: number = 18) => {
  switch (subject) {
    case 'Biology': return <Microscope size={size} />;
    case 'Physics': return <Atom size={size} />;
    case 'Chemistry': return <Beaker size={size} />;
    case 'English': return <BookA size={size} />;
    case 'Arabic': return <Languages size={size} />;
    case 'French': return <Globe size={size} />;
    default: return <Tag size={size} />;
  }
};

// Initial Navigation structure
const INITIAL_NAVIGATION = [
  { subject: 'Biology', lectures: ['Lecture 1', 'Lecture 2', 'Lecture 3'] },
  { subject: 'Physics', lectures: ['Lecture 1', 'Lecture 2', 'Lecture 3'] },
  { subject: 'Chemistry', lectures: ['Lecture 1', 'Lecture 2', 'Lecture 3'] },
  { subject: 'English', lectures: ['Lecture 1', 'Lecture 2', 'Lecture 3'] },
  { subject: 'Arabic', lectures: ['Lecture 1', 'Lecture 2', 'Lecture 3'] },
  { subject: 'French', lectures: ['Lecture 1', 'Lecture 2', 'Lecture 3'] }
];

// Mock data updated with subjects and lectures
const MOCK_MISTAKES = [
  {
    id: 1,
    subject: 'Physics',
    lecture: 'Lecture 1',
    topic: 'Kinematics',
    question: 'A car accelerates from rest at 2 m/s^2 for 5 seconds. What is its final velocity?',
    myAnswer: 'v = 2 + 5 = 7 m/s',
    correctAnswer: 'v = v0 + at = 0 + (2)(5) = 10 m/s',
    explanation: 'I added acceleration and time instead of multiplying them. The formula is v = v0 + at.',
    status: 'In Progress',
    source: 'Homework',
    date: '2026-03-25',
  },
  {
    id: 2,
    subject: 'Biology',
    lecture: 'Lecture 2',
    topic: 'Cellular Respiration',
    question: 'Where does the Krebs cycle take place in the cell?',
    myAnswer: 'Cytoplasm',
    correctAnswer: 'Mitochondrial Matrix',
    explanation: 'Glycolysis happens in the cytoplasm, but the Krebs cycle (Citric Acid Cycle) happens inside the mitochondria. I need to memorize the locations of each step.',
    status: 'Mastered',
    source: 'Quiz',
    date: '2026-03-24',
  },
  {
    id: 3,
    subject: 'Physics',
    lecture: 'Lecture 3',
    topic: 'Newton\'s Laws',
    question: 'If the net force on an object is zero, what can be said about its motion?',
    myAnswer: 'It is completely stationary.',
    correctAnswer: 'It is either stationary OR moving at a constant velocity.',
    explanation: 'I forgot about constant velocity! Zero net force just means zero acceleration, not necessarily zero speed.',
    status: 'Needs More Info',
    source: 'General Questions',
    date: '2026-03-22',
  },
  {
    id: 4,
    subject: 'Biology',
    lecture: 'Lecture 1',
    topic: 'Macromolecules',
    question: 'What type of bond links amino acids together in a protein?',
    myAnswer: 'Hydrogen bond',
    correctAnswer: 'Peptide bond',
    explanation: 'Hydrogen bonds hold the secondary structure (alpha helices/beta sheets) together, but the primary sequence is linked by covalent peptide bonds.',
    status: 'Completed',
    source: 'Quiz',
    date: '2026-03-20',
  },
  {
    id: 5,
    subject: 'Chemistry',
    lecture: 'Lecture 2',
    topic: 'Stoichiometry',
    question: 'How many moles of CO2 are produced from 2 moles of C2H6?',
    myAnswer: '2 moles',
    correctAnswer: '4 moles',
    explanation: 'I didn\'t balance the chemical equation first. 2 C2H6 + 7 O2 -> 4 CO2 + 6 H2O. Always balance the equation before doing mole ratios.',
    status: 'Mastered',
    source: 'Homework',
    date: '2026-03-18',
  },
  {
    id: 6,
    subject: 'English',
    lecture: 'Lecture 1',
    topic: 'Grammar',
    question: 'Identify the error: "The team of players are arriving today."',
    myAnswer: 'No error',
    correctAnswer: '"are" should be "is"',
    explanation: 'The subject is "team" (singular), not "players" (plural). So it must be "The team... is arriving".',
    status: 'Needs Review',
    source: 'General Questions',
    date: '2026-03-15',
  }
];

const VoiceRecorder = ({ onSave }: { onSave: (audioUrl: string) => void }) => {
  const [isRecording, setIsRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      chunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          chunksRef.current.push(e.data);
        }
      };

      mediaRecorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.readAsDataURL(blob);
        reader.onloadend = () => {
          const base64data = reader.result as string;
          onSave(base64data);
        };
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorder.start();
      setIsRecording(true);
    } catch (err) {
      console.error("Error accessing microphone", err);
      alert("Could not access microphone. Please ensure you have granted permission.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  };

  return (
    <button
      onClick={isRecording ? stopRecording : startRecording}
      className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
        isRecording 
          ? 'bg-red-100 text-red-700 hover:bg-red-200 animate-pulse' 
          : 'bg-rose-100 text-rose-700 hover:bg-rose-200'
      }`}
    >
      {isRecording ? <Square size={14} /> : <Mic size={14} />}
      {isRecording ? 'Stop Recording' : 'Record Voice Note'}
    </button>
  );
};

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<any>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [userNumber, setUserNumber] = useState('');
  const [authError, setAuthError] = useState('');
  const [navigation, setNavigation] = useState(INITIAL_NAVIGATION);
  const [mistakes, setMistakes] = useState<any[]>([]);
  const [selectedSubject, setSelectedSubject] = useState<string>('All');
  const [selectedLecture, setSelectedLecture] = useState<string>('All');
  const [zoomLevel, setZoomLevel] = useState(100);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  
  useEffect(() => {
    // Reset root font size in case it was previously changed by the old zoom method
    document.documentElement.style.fontSize = '';
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setIsAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!isAuthReady) return;
    
    if (user) {
      // Fetch user profile
      const userDocRef = doc(db, 'users', user.uid);
      const unsubscribeUser = onSnapshot(userDocRef, (docSnap) => {
        if (docSnap.exists()) {
          setUserProfile(docSnap.data());
        }
      });

      const q = query(collection(db, `users/${user.uid}/mistakes`));
      const unsubscribeMistakes = onSnapshot(q, (snapshot) => {
        const mistakesData = snapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        }));
        // Sort by date descending (newest first)
        mistakesData.sort((a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime());
        setMistakes(mistakesData);
      }, (error) => {
        handleFirestoreError(error, OperationType.LIST, `users/${user.uid}/mistakes`);
      });
      return () => {
        unsubscribeUser();
        unsubscribeMistakes();
      };
    } else {
      setMistakes([]);
      setUserProfile(null);
    }
  }, [user, isAuthReady]);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [uploadContext, setUploadContext] = useState<{subject: string, lecture: string} | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [subjectBackgrounds, setSubjectBackgrounds] = useState<Record<string, string>>({});
  const bgFileInputRef = useRef<HTMLInputElement>(null);

  const [isAddingSubject, setIsAddingSubject] = useState(false);
  const [newSubjectName, setNewSubjectName] = useState('');
  const [newSubjectLectures, setNewSubjectLectures] = useState(1);

  const [editingLecture, setEditingLecture] = useState<{subject: string, oldName: string} | null>(null);
  const [editingLectureInput, setEditingLectureInput] = useState('');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteInput, setNoteInput] = useState('');
  const [editingSourceId, setEditingSourceId] = useState<string | null>(null);
  const [customSourceInput, setCustomSourceInput] = useState('');
  const [openSourceDropdown, setOpenSourceDropdown] = useState<string | null>(null);
  const [customSources, setCustomSources] = useState<string[]>([]);
  
  const [editingMistakeId, setEditingMistakeId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<any>({});

  const handleBgFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      setSubjectBackgrounds(prev => ({
        ...prev,
        [selectedSubject]: reader.result as string
      }));
    };
    reader.readAsDataURL(file);
    if (bgFileInputRef.current) bgFileInputRef.current.value = '';
  };

  const removeBackground = () => {
    setSubjectBackgrounds(prev => {
      const next = { ...prev };
      delete next[selectedSubject];
      return next;
    });
  };

  const handleAddSubject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubjectName.trim()) return;

    const lectures = Array.from({ length: newSubjectLectures }, (_, i) => `Lecture ${i + 1}`);
    setNavigation([...navigation, { subject: newSubjectName.trim(), lectures }]);
    setNewSubjectName('');
    setNewSubjectLectures(1);
    setIsAddingSubject(false);
  };

  const handleEditLectureSubmit = (e: React.FormEvent, subject: string, oldName: string) => {
    e.preventDefault();
    const newName = editingLectureInput.trim();
    if (!newName || newName === oldName) {
      setEditingLecture(null);
      return;
    }

    setNavigation(prev => prev.map(nav => {
      if (nav.subject === subject) {
        return {
          ...nav,
          lectures: nav.lectures.map(l => l === oldName ? newName : l)
        };
      }
      return nav;
    }));

    const mistakesToUpdate = mistakes.filter(m => m.subject === subject && m.lecture === oldName);
    mistakesToUpdate.forEach(async (m) => {
      try {
        await updateDoc(doc(db, `users/${user!.uid}/mistakes/${m.id}`), { lecture: newName });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${user!.uid}/mistakes/${m.id}`);
      }
    });

    if (selectedSubject === subject && selectedLecture === oldName) {
      setSelectedLecture(newName);
    }

    setEditingLecture(null);
  };

  const handleDeleteLecture = (subject: string, lecture: string) => {
    setNavigation(prev => {
      return prev.map(nav => {
        if (nav.subject === subject) {
          return {
            ...nav,
            lectures: nav.lectures.filter(l => l !== lecture)
          };
        }
        return nav;
      }).filter(nav => nav.lectures.length > 0);
    });

    const subjectObj = navigation.find(n => n.subject === subject);
    const isLastLecture = subjectObj?.lectures.length === 1 && subjectObj.lectures[0] === lecture;

    if (isLastLecture) {
      if (selectedSubject === subject) {
        setSelectedSubject('All');
        setSelectedLecture('All');
      }
    } else {
      if (selectedSubject === subject && selectedLecture === lecture) {
        setSelectedLecture('All');
      }
    }
  };

  const triggerUpload = (subject: string, lecture: string) => {
    setUploadContext({ subject, lecture });
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!user) return;
    const originalFile = e.target.files?.[0];
    if (!originalFile || !uploadContext) return;

    setIsAnalyzing(true);
    
    let file = originalFile;
    if (file.type === 'image/heic' || file.name.toLowerCase().endsWith('.heic')) {
      try {
        const convertedBlob = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.8 });
        const blobArray = Array.isArray(convertedBlob) ? convertedBlob : [convertedBlob];
        file = new File(blobArray, file.name.replace(/\.heic$/i, '.jpg'), { type: 'image/jpeg' });
      } catch (e) {
        console.error("HEIC conversion error", e);
        alert("Failed to convert HEIC image. Please try a different format.");
        setIsAnalyzing(false);
        setUploadContext(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
        return;
      }
    }

    try {
      const reader = new FileReader();
      reader.onloadend = async () => {
        const img = new Image();
        img.onload = async () => {
          try {
            const canvas = document.createElement('canvas');
            const MAX_WIDTH = 1200;
            const MAX_HEIGHT = 1200;
            let width = img.width;
            let height = img.height;

            if (width > height) {
              if (width > MAX_WIDTH) {
                height *= MAX_WIDTH / width;
                width = MAX_WIDTH;
              }
            } else {
              if (height > MAX_HEIGHT) {
                width *= MAX_HEIGHT / height;
                height = MAX_HEIGHT;
              }
            }

            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.drawImage(img, 0, 0, width, height);
            }
            
            const compressedBase64 = canvas.toDataURL('image/jpeg', 0.8);
            const base64Data = compressedBase64.split(',')[1];
            const mimeType = 'image/jpeg';
            
            let aiData;
            try {
              const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY as string });
              const response = await ai.models.generateContent({
                model: 'gemini-3-flash-preview',
                contents: {
                  parts: [
                    {
                      inlineData: {
                        data: base64Data,
                        mimeType: mimeType
                      }
                    },
                    {
                      text: `Analyze this image of a student's homework/test mistake for a ${uploadContext.subject} class. Extract the question, the student's incorrect answer, the correct answer, and provide a helpful explanation of the mistake and how to solve it correctly. Also identify the specific topic.`
                    }
                  ]
                },
                config: {
                  responseMimeType: "application/json",
                  responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                      topic: { type: Type.STRING, description: "The specific topic of the question" },
                      source: { type: Type.STRING, description: "Whether this is from a 'Quiz', 'Homework', or 'General Questions'" },
                      question: { type: Type.STRING, description: "The question text" },
                      myAnswer: { type: Type.STRING, description: "The student's incorrect answer" },
                      correctAnswer: { type: Type.STRING, description: "The correct answer" },
                      explanation: { type: Type.STRING, description: "Explanation of why the student was wrong and how to get the right answer" },
                      difficulty: { type: Type.NUMBER, description: "Estimated difficulty percentage of the question (0-100)" }
                    },
                    required: ["topic", "question", "myAnswer", "correctAnswer", "explanation", "difficulty"]
                  }
                }
              });

              if (response.text) {
                let jsonStr = response.text.trim();
                if (jsonStr.startsWith('```json')) {
                  jsonStr = jsonStr.replace(/^```json\n/, '').replace(/\n```$/, '');
                } else if (jsonStr.startsWith('```')) {
                  jsonStr = jsonStr.replace(/^```\n/, '').replace(/\n```$/, '');
                }
                aiData = JSON.parse(jsonStr);
              }
            } catch (aiErr: any) {
              console.error("AI Generation Error:", aiErr);
              alert(`AI Error: ${aiErr.message || 'Failed to analyze image'}`);
              setIsAnalyzing(false);
              setUploadContext(null);
              if (fileInputRef.current) fileInputRef.current.value = '';
              return;
            }

            if (aiData) {
              const newMistake = {
                uid: user.uid,
                subject: String(uploadContext.subject),
                lecture: String(uploadContext.lecture),
                topic: String(aiData.topic || 'General'),
                source: String(aiData.source || 'General Questions'),
                question: String(aiData.question || 'Unknown Question'),
                myAnswer: String(aiData.myAnswer || 'Unknown'),
                correctAnswer: String(aiData.correctAnswer || 'Unknown'),
                explanation: String(aiData.explanation || 'No explanation provided.'),
                difficulty: typeof aiData.difficulty === 'number' ? aiData.difficulty : (Number(aiData.difficulty) || 50),
                status: 'Needs Review',
                date: new Date().toISOString().split('T')[0],
                createdAt: serverTimestamp(),
              };
              
              try {
                await setDoc(doc(collection(db, `users/${user.uid}/mistakes`)), newMistake);
                setSelectedSubject(uploadContext.subject);
                setSelectedLecture(uploadContext.lecture);
              } catch (fsError: any) {
                console.error("Firestore Error:", fsError);
                alert(`Database Error: ${fsError.message || 'Failed to save mistake'}`);
              }
            }
          } catch (err: any) {
            console.error("Processing Error:", err);
            alert(`Processing Error: ${err.message || 'Failed to process image'}`);
          } finally {
            setIsAnalyzing(false);
            setUploadContext(null);
            if (fileInputRef.current) fileInputRef.current.value = '';
          }
        };
        img.onerror = () => {
          alert("Failed to load the image. Please try a different photo.");
          setIsAnalyzing(false);
          setUploadContext(null);
          if (fileInputRef.current) fileInputRef.current.value = '';
        };
        img.src = reader.result as string;
      };
      reader.readAsDataURL(file);
    } catch (err: any) {
      console.error("File Read Error:", err);
      alert(`File Error: ${err.message || 'Failed to read file'}`);
      setIsAnalyzing(false);
      setUploadContext(null);
    }
  };

  // Filter mistakes based on selection
  const filteredMistakes = mistakes.filter(mistake => {
    const matchSubject = selectedSubject === 'All' || mistake.subject === selectedSubject;
    const matchLecture = selectedLecture === 'All' || mistake.lecture === selectedLecture;
    return matchSubject && matchLecture;
  });

  const updateMistakeStatus = async (id: string, newStatus: string) => {
    if (!user) return;
    try {
      await updateDoc(doc(db, `users/${user.uid}/mistakes/${id}`), { status: newStatus });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}/mistakes/${id}`);
    }
  };

  const updateMistakeSource = async (id: string, newSource: string) => {
    if (!user) return;
    try {
      await updateDoc(doc(db, `users/${user.uid}/mistakes/${id}`), { source: newSource });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}/mistakes/${id}`);
    }
  };

  const updateMistakeDifficulty = async (id: string, difficulty: number) => {
    if (!user) return;
    try {
      await updateDoc(doc(db, `users/${user.uid}/mistakes/${id}`), { difficulty });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}/mistakes/${id}`);
    }
  };

  const handleSaveNote = async (id: string) => {
    if (!user) return;
    try {
      await updateDoc(doc(db, `users/${user.uid}/mistakes/${id}`), { note: noteInput });
      setEditingNoteId(null);
      setNoteInput('');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}/mistakes/${id}`);
    }
  };

  const handleSaveAudio = async (id: string, audioUrl: string) => {
    if (!user) return;
    try {
      await updateDoc(doc(db, `users/${user.uid}/mistakes/${id}`), { audioUrl });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}/mistakes/${id}`);
    }
  };

  const handleDeleteAudio = async (id: string) => {
    if (!user) return;
    try {
      await updateDoc(doc(db, `users/${user.uid}/mistakes/${id}`), { audioUrl: null });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}/mistakes/${id}`);
    }
  };

  const handleVideoUpload = async (id: string, e: React.ChangeEvent<HTMLInputElement>) => {
    if (!user) return;
    const file = e.target.files?.[0];
    if (!file) return;
    
    if (file.size > 700 * 1024) {
      alert("Video file is too large for database storage. Please select a file under 700KB.");
      return;
    }

    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onloadend = async () => {
      const videoUrl = reader.result as string;
      try {
        await updateDoc(doc(db, `users/${user.uid}/mistakes/${id}`), { videoUrl });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}/mistakes/${id}`);
      }
    };
  };

  const handleDeleteVideo = async (id: string) => {
    if (!user) return;
    try {
      await updateDoc(doc(db, `users/${user.uid}/mistakes/${id}`), { videoUrl: null });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}/mistakes/${id}`);
    }
  };

  const handleDeleteMistake = async (id: string) => {
    if (!user) return;
    try {
      await deleteDoc(doc(db, `users/${user.uid}/mistakes/${id}`));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${user.uid}/mistakes/${id}`);
    }
  };

  const handleEditMistake = (mistake: any) => {
    setEditingMistakeId(mistake.id);
    setEditForm({
      question: mistake.question || '',
      myAnswer: mistake.myAnswer || '',
      correctAnswer: mistake.correctAnswer || '',
      explanation: mistake.explanation || '',
      topic: mistake.topic || '',
    });
  };

  const handleSaveEditMistake = async (id: string) => {
    if (!user) return;
    try {
      await updateDoc(doc(db, `users/${user.uid}/mistakes/${id}`), {
        question: editForm.question,
        myAnswer: editForm.myAnswer,
        correctAnswer: editForm.correctAnswer,
        explanation: editForm.explanation,
        topic: editForm.topic,
      });
      setEditingMistakeId(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}/mistakes/${id}`);
    }
  };

  if (!isAuthReady) {
    return (
      <div className="flex h-screen items-center justify-center bg-rose-50">
        <Loader2 className="animate-spin text-rose-500" size={32} />
      </div>
    );
  }

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    
    if (authMode === 'signup' && (!username || !userNumber)) {
      setAuthError('Please fill in all fields');
      return;
    }

    try {
      if (authMode === 'signup') {
        const userCredential = await createUserWithEmailAndPassword(auth, email, password);
        await setDoc(doc(db, 'users', userCredential.user.uid), {
          uid: userCredential.user.uid,
          email,
          username,
          userNumber,
          createdAt: serverTimestamp()
        });
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
    } catch (error: any) {
      setAuthError(error.message || 'Authentication failed');
    }
  };

  if (!user) {
    return (
      <div className="flex h-screen items-center justify-center bg-rose-50 font-sans">
        <div className="bg-white p-8 rounded-2xl shadow-xl max-w-md w-full text-center border border-rose-100">
          <div className="w-16 h-16 bg-rose-100 rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-inner">
            <BookOpen className="text-rose-500" size={32} />
          </div>
          <h1 className="text-3xl font-bold text-stone-800 mb-2">Mistake Journal</h1>
          <p className="text-stone-500 mb-6 text-sm">Sign in to save your mistakes and track your progress securely.</p>
          
          <form onSubmit={handleEmailAuth} className="space-y-4 mb-6 text-left">
            {authError && (
              <div className="p-3 bg-red-50 text-red-600 text-sm rounded-lg border border-red-100">
                {authError}
              </div>
            )}
            
            {authMode === 'signup' && (
              <>
                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">Username</label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:ring-2 focus:ring-rose-500 focus:border-rose-500 outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-stone-700 mb-1">User Number</label>
                  <input
                    type="text"
                    value={userNumber}
                    onChange={(e) => setUserNumber(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:ring-2 focus:ring-rose-500 focus:border-rose-500 outline-none"
                    required
                  />
                </div>
              </>
            )}
            
            <div>
              <label className="block text-sm font-medium text-stone-700 mb-1">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:ring-2 focus:ring-rose-500 focus:border-rose-500 outline-none"
                required
              />
            </div>
            
            <div>
              <label className="block text-sm font-medium text-stone-700 mb-1">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:ring-2 focus:ring-rose-500 focus:border-rose-500 outline-none"
                required
              />
            </div>

            <button
              type="submit"
              className="w-full bg-rose-600 text-white font-medium py-2.5 px-4 rounded-xl hover:bg-rose-700 transition-colors shadow-sm"
            >
              {authMode === 'login' ? 'Sign In' : 'Create Account'}
            </button>
          </form>

          <div className="flex items-center gap-4 mb-6">
            <div className="flex-1 h-px bg-stone-200"></div>
            <span className="text-sm text-stone-400">or</span>
            <div className="flex-1 h-px bg-stone-200"></div>
          </div>

          <button
            onClick={async () => {
              try {
                const user = await signInWithGoogle();
                if (user) {
                  // Ensure user document exists for Google sign-ins too
                  const userDocRef = doc(db, 'users', user.uid);
                  const userDocSnap = await getDoc(userDocRef);
                  if (!userDocSnap.exists()) {
                    await setDoc(userDocRef, {
                      uid: user.uid,
                      email: user.email,
                      username: user.displayName || 'Google User',
                      userNumber: 'N/A',
                      createdAt: serverTimestamp()
                    });
                  }
                }
              } catch (error: any) {
                setAuthError(error.message || 'Google sign in failed');
              }
            }}
            className="w-full flex items-center justify-center gap-3 bg-white border border-stone-200 text-stone-700 font-medium py-2.5 px-4 rounded-xl hover:bg-stone-50 transition-colors shadow-sm mb-4"
          >
            <svg viewBox="0 0 24 24" width="20" height="20" xmlns="http://www.w3.org/2000/svg">
              <g transform="matrix(1, 0, 0, 1, 27.009001, -39.238998)">
                <path fill="#4285F4" d="M -3.264 51.509 C -3.264 50.719 -3.334 49.969 -3.454 49.239 L -14.754 49.239 L -14.754 53.749 L -8.284 53.749 C -8.574 55.229 -9.424 56.479 -10.684 57.329 L -10.684 60.329 L -6.824 60.329 C -4.564 58.239 -3.264 55.159 -3.264 51.509 Z"/>
                <path fill="#34A853" d="M -14.754 63.239 C -11.514 63.239 -8.804 62.159 -6.824 60.329 L -10.684 57.329 C -11.764 58.049 -13.134 58.489 -14.754 58.489 C -17.884 58.489 -20.534 56.379 -21.484 53.529 L -25.464 53.529 L -25.464 56.619 C -23.494 60.539 -19.444 63.239 -14.754 63.239 Z"/>
                <path fill="#FBBC05" d="M -21.484 53.529 C -21.734 52.809 -21.864 52.039 -21.864 51.239 C -21.864 50.439 -21.724 49.669 -21.484 48.949 L -21.484 45.859 L -25.464 45.859 C -26.284 47.479 -26.754 49.299 -26.754 51.239 C -26.754 53.179 -26.284 54.999 -25.464 56.619 L -21.484 53.529 Z"/>
                <path fill="#EA4335" d="M -14.754 43.989 C -12.984 43.989 -11.404 44.599 -10.154 45.789 L -6.734 42.369 C -8.804 40.429 -11.514 39.239 -14.754 39.239 C -19.444 39.239 -23.494 41.939 -25.464 45.859 L -21.484 48.949 C -20.534 46.099 -17.884 43.989 -14.754 43.989 Z"/>
              </g>
            </svg>
            Continue with Google
          </button>

          <button
            onClick={() => {
              setAuthMode(authMode === 'login' ? 'signup' : 'login');
              setAuthError('');
            }}
            className="text-sm text-rose-600 hover:text-rose-700 font-medium"
          >
            {authMode === 'login' ? "Don't have an account? Sign up" : 'Already have an account? Sign in'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-rose-50 text-stone-900 font-sans overflow-hidden">
      <style>{`
        :root {
          --text-zoom: ${zoomLevel / 100};
        }
        .text-xs { font-size: calc(0.75rem * var(--text-zoom)) !important; line-height: calc(1rem * var(--text-zoom)) !important; }
        .text-sm { font-size: calc(0.875rem * var(--text-zoom)) !important; line-height: calc(1.25rem * var(--text-zoom)) !important; }
        .text-base { font-size: calc(1rem * var(--text-zoom)) !important; line-height: calc(1.5rem * var(--text-zoom)) !important; }
        .text-lg { font-size: calc(1.125rem * var(--text-zoom)) !important; line-height: calc(1.75rem * var(--text-zoom)) !important; }
        .text-xl { font-size: calc(1.25rem * var(--text-zoom)) !important; line-height: calc(1.75rem * var(--text-zoom)) !important; }
        .text-2xl { font-size: calc(1.5rem * var(--text-zoom)) !important; line-height: calc(2rem * var(--text-zoom)) !important; }
        body { font-size: calc(1rem * var(--text-zoom)) !important; }
      `}</style>
      {/* Hidden File Input */}
      <input 
        type="file" 
        ref={fileInputRef} 
        onChange={handleFileChange} 
        accept="image/*" 
        capture="environment" 
        className="hidden" 
      />
      <input 
        type="file" 
        ref={bgFileInputRef} 
        onChange={handleBgFileChange} 
        accept="image/*" 
        className="hidden" 
      />

      {/* Loading Overlay */}
      {isAnalyzing && (
        <div className="fixed inset-0 bg-stone-900/50 backdrop-blur-sm z-50 flex items-center justify-center">
          <div className="bg-white rounded-2xl p-8 max-w-sm w-full mx-4 shadow-2xl flex flex-col items-center text-center">
            <div className="bg-pink-100 text-pink-600 p-4 rounded-full mb-4">
              <Loader2 size={32} className="animate-spin" />
            </div>
            <h3 className="text-xl font-bold text-stone-900 mb-2">Analyzing Mistake...</h3>
            <p className="text-stone-500 text-sm">
              AI is reading your photo to extract the question, your answer, and the correct explanation.
            </p>
          </div>
        </div>
      )}

      {/* Add Subject Modal */}
      {isAddingSubject && (
        <div className="fixed inset-0 bg-stone-900/50 backdrop-blur-sm z-50 flex items-center justify-center">
          <div className="bg-white rounded-2xl p-6 max-w-sm w-full mx-4 shadow-2xl">
            <h3 className="text-xl font-bold text-stone-900 mb-4">Add New Subject</h3>
            <form onSubmit={handleAddSubject}>
              <div className="mb-4">
                <label className="block text-sm font-medium text-stone-700 mb-1">Subject Name</label>
                <input 
                  type="text" 
                  value={newSubjectName} 
                  onChange={e => setNewSubjectName(e.target.value)} 
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-pink-500 focus:border-pink-500 outline-none" 
                  placeholder="e.g. Mathematics" 
                  required 
                />
              </div>
              <div className="mb-6">
                <label className="block text-sm font-medium text-stone-700 mb-1">Number of Lectures</label>
                <input 
                  type="number" 
                  min="1" 
                  max="50" 
                  value={newSubjectLectures} 
                  onChange={e => setNewSubjectLectures(parseInt(e.target.value) || 1)} 
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 focus:ring-2 focus:ring-pink-500 focus:border-pink-500 outline-none" 
                  required 
                />
              </div>
              <div className="flex justify-end gap-2">
                <button 
                  type="button" 
                  onClick={() => setIsAddingSubject(false)} 
                  className="px-4 py-2 text-stone-600 hover:bg-stone-100 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button 
                  type="submit" 
                  className="px-4 py-2 bg-pink-600 text-white rounded-lg hover:bg-pink-700 transition-colors"
                >
                  Add Subject
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Sidebar */}
      <aside className={`w-64 bg-rose-950 text-rose-200 flex flex-col flex-shrink-0 transition-all duration-300 ease-in-out ${isSidebarOpen ? 'ml-0' : '-ml-64'}`}>
        <div className="h-16 flex items-center px-6 border-b border-rose-900">
          <div className="flex items-center gap-2 text-white">
            <div className="bg-pink-500 p-1.5 rounded-lg">
              <BookOpen size={18} />
            </div>
            <span className="font-bold text-lg tracking-tight">Mistake Journal</span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto py-6 px-4 space-y-8">
          {/* All Subjects Toggle */}
          <button 
            onClick={() => { setSelectedSubject('All'); setSelectedLecture('All'); setIsSidebarOpen(false); }}
            className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg transition-colors ${
              selectedSubject === 'All' ? 'bg-pink-600 text-white' : 'hover:bg-rose-900 hover:text-white'
            }`}
          >
            <Layers size={18} />
            <span className="font-medium">All Subjects</span>
          </button>

          {/* Navigation Groups */}
          {navigation.map((nav) => (
            <div key={nav.subject}>
              <button 
                onClick={() => { setSelectedSubject(nav.subject); setSelectedLecture('All'); setIsSidebarOpen(false); }}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg mb-1 transition-colors ${
                  selectedSubject === nav.subject && selectedLecture === 'All' 
                    ? 'bg-rose-900 text-white font-medium' 
                    : 'hover:bg-rose-900/50 hover:text-white font-medium text-rose-300'
                }`}
              >
                {getSubjectIcon(nav.subject, 18)}
                <span>{nav.subject}</span>
              </button>
              
              <ul className="mt-1 space-y-1">
                {nav.lectures.map((lecture) => {
                  const isActive = selectedSubject === nav.subject && selectedLecture === lecture;
                  const isEditing = editingLecture?.subject === nav.subject && editingLecture?.oldName === lecture;

                  return (
                    <li key={lecture} className="group flex items-center justify-between pr-2">
                      {isEditing ? (
                        <form 
                          onSubmit={(e) => handleEditLectureSubmit(e, nav.subject, lecture)} 
                          className="flex-1 flex items-center pl-10 py-1 pr-1"
                        >
                          <input 
                            autoFocus
                            value={editingLectureInput}
                            onChange={(e) => setEditingLectureInput(e.target.value)}
                            className="w-full bg-rose-900 text-white px-2 py-1 rounded text-sm outline-none focus:ring-1 focus:ring-pink-500"
                          />
                          <button type="submit" className="p-1 text-emerald-400 hover:text-emerald-300"><Check size={14} /></button>
                          <button type="button" onClick={() => setEditingLecture(null)} className="p-1 text-rose-400 hover:text-rose-300"><X size={14} /></button>
                        </form>
                      ) : (
                        <>
                          <button
                            onClick={() => { setSelectedSubject(nav.subject); setSelectedLecture(lecture); setIsSidebarOpen(false); }}
                            className={`flex-1 flex items-center pl-10 py-2 rounded-lg text-sm transition-colors text-left ${
                              isActive 
                                ? 'bg-pink-500/20 text-pink-300 font-medium' 
                                : 'text-rose-300 hover:text-rose-100 hover:bg-rose-900/50'
                            }`}
                          >
                            <ChevronRight size={14} className={`mr-1 transition-transform flex-shrink-0 ${isActive ? 'translate-x-1 text-pink-400' : 'opacity-0'}`} />
                            <span className="truncate">{lecture}</span>
                          </button>
                          <div className="flex items-center opacity-0 group-hover:opacity-100 transition-opacity">
                            <button 
                              onClick={() => { setEditingLecture({subject: nav.subject, oldName: lecture}); setEditingLectureInput(lecture); }}
                              className="p-1.5 text-rose-400 hover:text-pink-300 hover:bg-rose-900 rounded"
                              title="Edit lecture name"
                            >
                              <Pencil size={14} />
                            </button>
                            <button 
                              onClick={() => handleDeleteLecture(nav.subject, lecture)}
                              className="p-1.5 text-rose-400 hover:text-red-400 hover:bg-rose-900 rounded"
                              title="Delete lecture"
                            >
                              <Trash2 size={14} />
                            </button>
                            <button 
                              onClick={() => triggerUpload(nav.subject, lecture)}
                              className="p-1.5 text-rose-400 hover:text-pink-300 hover:bg-rose-900 rounded"
                              title="Add mistake via photo"
                            >
                              <Camera size={14} />
                            </button>
                          </div>
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}

          {/* Add Subject Button */}
          <button
            onClick={() => setIsAddingSubject(true)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 mt-4 rounded-lg border border-rose-800 text-rose-300 hover:bg-rose-900 hover:text-white transition-colors border-dashed"
          >
            <Plus size={18} />
            <span className="font-medium">Add Subject</span>
          </button>
        </div>

        {/* User Profile & Logout */}
        <div className="p-4 border-t border-rose-900 bg-rose-950/50">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3 overflow-hidden">
              {user?.photoURL ? (
                <img src={user.photoURL} alt="Profile" className="w-8 h-8 rounded-full border border-rose-800" referrerPolicy="no-referrer" />
              ) : (
                <div className="w-8 h-8 rounded-full bg-rose-800 flex items-center justify-center text-rose-200 font-bold">
                  {user?.email?.[0].toUpperCase() || 'U'}
                </div>
              )}
              <div className="flex flex-col overflow-hidden">
                <span className="text-sm font-medium text-white truncate">{userProfile?.username || user?.displayName || 'User'}</span>
                <span className="text-xs text-rose-400 truncate">{user?.email}</span>
              </div>
            </div>
            <button 
              onClick={logout}
              className="p-2 text-rose-400 hover:text-white hover:bg-rose-800 rounded-lg transition-colors"
              title="Sign Out"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col h-screen overflow-hidden relative">
        {subjectBackgrounds[selectedSubject] && (
          <>
            <div 
              className="absolute inset-0 z-0"
              style={{
                backgroundImage: `url(${subjectBackgrounds[selectedSubject]})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }}
            />
            <div className="absolute inset-0 bg-rose-50/70 backdrop-blur-[2px] z-0" />
          </>
        )}

        {/* Header */}
        <header className="relative z-50 bg-white/80 backdrop-blur-md border-b border-rose-200 h-16 flex items-center px-8 flex-shrink-0">
          <button 
            onClick={() => setIsSidebarOpen(!isSidebarOpen)}
            className="mr-4 p-2 text-pink-500 hover:bg-pink-50 rounded-full transition-colors"
            title="Toggle Sidebar"
          >
            <Heart size={24} fill={isSidebarOpen ? "currentColor" : "none"} />
          </button>
          <div className="flex items-center text-sm text-stone-500">
            <span>{selectedSubject}</span>
            <ChevronRight size={14} className="mx-2" />
            <span className="font-medium text-stone-900">{selectedLecture}</span>
          </div>
          <div className="ml-auto flex items-center gap-4 md:gap-6">
            {selectedSubject !== 'All' && selectedLecture !== 'All' && (
              <button 
                onClick={() => triggerUpload(selectedSubject, selectedLecture)}
                className="flex items-center gap-2 bg-pink-600 hover:bg-pink-700 text-white px-5 py-2 rounded-lg text-sm font-medium transition-colors shadow-sm"
              >
                <Camera size={16} />
                Scan Mistake
              </button>
            )}
            <span className="text-sm font-medium text-stone-600 bg-rose-100 px-4 py-1.5 rounded-full border border-rose-200">
              {filteredMistakes.length} {filteredMistakes.length === 1 ? 'Entry' : 'Entries'}
            </span>

            {/* Settings Menu */}
            <div className="relative">
              <button 
                onClick={() => setIsSettingsOpen(!isSettingsOpen)}
                className="p-2 text-stone-500 hover:bg-rose-100 rounded-full transition-colors"
                title="Settings"
              >
                <MoreVertical size={20} />
              </button>

              {isSettingsOpen && (
                <>
                  <div 
                    className="fixed inset-0 z-40" 
                    onClick={() => setIsSettingsOpen(false)}
                  />
                  <div className="absolute right-0 mt-2 w-80 bg-white rounded-xl shadow-2xl border border-stone-200 z-[60] overflow-hidden flex flex-col">
                    
                    <div className="px-5 py-4 border-b border-stone-100 bg-stone-50/50">
                      <h3 className="font-semibold text-stone-800">Display Settings</h3>
                      <p className="text-xs text-stone-500 mt-0.5">Customize your learning environment</p>
                    </div>
                    
                    <div className="p-5 flex flex-col gap-6">
                      {/* Font Size Controls */}
                      <div>
                        <div className="flex items-center justify-between mb-3">
                          <h4 className="text-sm font-medium text-stone-700">Text Size</h4>
                          <span className="text-xs font-semibold text-pink-600 bg-pink-50 px-2 py-1 rounded-md">{zoomLevel}%</span>
                        </div>
                        <div className="flex items-center gap-3 bg-stone-50 px-4 py-3 rounded-lg border border-stone-100">
                          <span className="text-xs font-bold text-stone-400">A</span>
                          <input 
                            type="range" 
                            min="80" 
                            max="150" 
                            step="5"
                            value={zoomLevel}
                            onChange={(e) => setZoomLevel(Number(e.target.value))}
                            className="flex-1 accent-pink-500 cursor-pointer"
                            title={`Text size: ${zoomLevel}%`}
                          />
                          <span className="text-base font-bold text-stone-600">A</span>
                        </div>
                      </div>

                      {/* Wallpaper Controls */}
                      <div>
                        <h4 className="text-sm font-medium text-stone-700 mb-3">
                          {selectedSubject === 'All' ? 'Global Wallpaper' : 'Subject Wallpaper'}
                        </h4>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => { bgFileInputRef.current?.click(); setIsSettingsOpen(false); }}
                            className="flex-1 flex items-center justify-center gap-2 bg-white border border-stone-200 hover:border-pink-300 hover:bg-pink-50 text-stone-700 px-4 py-2.5 rounded-lg text-sm font-medium transition-all shadow-sm"
                          >
                            <ImageIcon size={16} className="text-pink-500" />
                            <span>Choose Image</span>
                          </button>
                          {subjectBackgrounds[selectedSubject] && (
                            <button
                              onClick={() => { removeBackground(); setIsSettingsOpen(false); }}
                              className="p-2.5 text-red-500 hover:bg-red-50 border border-red-100 rounded-lg transition-colors"
                              title="Remove Wallpaper"
                            >
                              <Trash2 size={18} />
                            </button>
                          )}
                        </div>
                        <p className="text-xs text-stone-400 mt-2 leading-relaxed">
                          {selectedSubject === 'All' 
                            ? 'Sets the background for all subjects without a specific wallpaper.' 
                            : `Sets a specific background just for ${selectedSubject}.`}
                        </p>
                      </div>
                    </div>

                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Scrollable Content */}
        <main className="relative z-10 flex-1 overflow-y-auto p-8">
          <div className="max-w-4xl mx-auto">
            <div className="mb-8">
              <h2 className="text-2xl font-bold text-stone-900">
                {selectedSubject === 'All' ? 'All Reviews' : `${selectedSubject} - ${selectedLecture}`}
              </h2>
              <p className="text-stone-500 mt-1">Review your logged mistakes and explanations.</p>
            </div>

            {filteredMistakes.length === 0 ? (
              <div className="text-center py-12 bg-white rounded-xl border border-rose-200 border-dashed">
                <CheckCircle2 size={48} className="mx-auto text-pink-200 mb-4" />
                <h3 className="text-lg font-medium text-stone-900">No mistakes logged here!</h3>
                <p className="text-stone-500 mt-1">You haven't recorded any mistakes for this section yet.</p>
              </div>
            ) : (
              <div className="space-y-6">
                {filteredMistakes.map((mistake) => (
                  <div key={mistake.id} className="bg-white rounded-xl shadow-sm border border-rose-100 transition-all hover:shadow-md hover:border-pink-200">
                    
                    {/* Card Header */}
                    <div className="px-6 py-4 border-b border-rose-50 bg-rose-50/30 flex justify-between items-start rounded-t-xl">
                      <div className="flex flex-wrap gap-2 items-center">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-pink-50 text-pink-700 border border-pink-100">
                          {getSubjectIcon(mistake.subject, 12)}
                          {mistake.subject}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-white text-stone-600 border border-rose-200 shadow-sm">
                          {mistake.lecture}
                        </span>
                        <div className="relative">
                          <button 
                            onClick={() => {
                              if (openSourceDropdown === mistake.id) {
                                setOpenSourceDropdown(null);
                                setEditingSourceId(null);
                              } else {
                                setOpenSourceDropdown(mistake.id);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-stone-50 text-stone-600 border border-stone-200 shadow-sm hover:bg-stone-100 transition-colors"
                          >
                            {mistake.source || 'General Questions'}
                            <ChevronDown size={12} />
                          </button>
                          
                          {openSourceDropdown === mistake.id && (
                            <>
                              <div className="fixed inset-0 z-40" onClick={() => { setOpenSourceDropdown(null); setEditingSourceId(null); }} />
                              <div className="absolute top-full left-0 mt-1 w-48 bg-white border border-stone-200 rounded-md shadow-lg z-50 py-1">
                                {['General Questions', 'Quiz', 'Homework'].map(src => (
                                  <button
                                    key={src}
                                    onClick={() => { updateMistakeSource(mistake.id, src); setOpenSourceDropdown(null); }}
                                    className="w-full text-left px-3 py-1.5 text-xs text-stone-700 hover:bg-stone-50"
                                  >
                                    {src}
                                  </button>
                                ))}
                                {customSources.map(src => (
                                  <div key={src} className="flex items-center justify-between hover:bg-stone-50 px-3 py-1.5 relative z-50">
                                    <button
                                      onClick={() => { updateMistakeSource(mistake.id, src); setOpenSourceDropdown(null); }}
                                      className="text-left text-xs text-stone-700 flex-1"
                                    >
                                      {src}
                                    </button>
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setCustomSources(prev => prev.filter(s => s !== src));
                                        const mistakesToUpdate = mistakes.filter(m => m.source === src);
                                        mistakesToUpdate.forEach(async (m) => {
                                          try {
                                            await updateDoc(doc(db, `users/${user!.uid}/mistakes/${m.id}`), { source: 'General Questions' });
                                          } catch (error) {
                                            handleFirestoreError(error, OperationType.UPDATE, `users/${user!.uid}/mistakes/${m.id}`);
                                          }
                                        });
                                      }}
                                      className="text-stone-400 hover:text-red-500 p-1 rounded hover:bg-red-50"
                                      title="Delete custom source"
                                    >
                                      <X size={12} />
                                    </button>
                                  </div>
                                ))}
                                
                                {!['General Questions', 'Quiz', 'Homework'].includes(mistake.source) && mistake.source && !customSources.includes(mistake.source) && (
                                  <div className="flex items-center justify-between hover:bg-stone-50 px-3 py-1.5 relative z-50">
                                    <button
                                      onClick={() => { setOpenSourceDropdown(null); }}
                                      className="text-left text-xs text-stone-700 flex-1"
                                    >
                                      {mistake.source}
                                    </button>
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        updateMistakeSource(mistake.id, 'General Questions');
                                      }}
                                      className="text-stone-400 hover:text-red-500 p-1 rounded hover:bg-red-50"
                                      title="Delete custom source"
                                    >
                                      <X size={12} />
                                    </button>
                                  </div>
                                )}

                                <div className="border-t border-stone-100 mt-1 pt-1 px-2 relative z-50">
                                  {editingSourceId === mistake.id ? (
                                    <input
                                      type="text"
                                      autoFocus
                                      value={customSourceInput}
                                      onChange={(e) => setCustomSourceInput(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          const val = customSourceInput.trim();
                                          if (val) {
                                            if (!['General Questions', 'Quiz', 'Homework'].includes(val) && !customSources.includes(val)) {
                                              setCustomSources(prev => [...prev, val]);
                                            }
                                            updateMistakeSource(mistake.id, val);
                                          }
                                          setEditingSourceId(null);
                                          setOpenSourceDropdown(null);
                                        } else if (e.key === 'Escape') {
                                          setEditingSourceId(null);
                                        }
                                      }}
                                      className="w-full px-2 py-1 text-xs border border-stone-300 rounded outline-none focus:border-pink-300"
                                      placeholder="Custom source..."
                                    />
                                  ) : (
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setEditingSourceId(mistake.id);
                                        setCustomSourceInput('');
                                      }}
                                      className="w-full text-left px-1 py-1 text-xs text-stone-500 hover:text-stone-700 font-medium flex items-center gap-1 rounded hover:bg-stone-50"
                                    >
                                      <Plus size={12} />
                                    </button>
                                  )}
                                </div>
                              </div>
                            </>
                          )}
                        </div>
                        <span className="text-sm text-stone-400 font-medium ml-1">
                          &bull; {mistake.topic}
                        </span>
                      </div>
                      <div className="flex items-center gap-4">
                        <div className="flex items-center gap-2 bg-white px-2.5 py-1 rounded-full border border-rose-100 shadow-sm group">
                          <span className="text-[10px] font-bold text-rose-400 uppercase tracking-wider">Difficulty</span>
                          <div 
                            className="relative w-24 h-3 bg-stone-100 rounded-full overflow-hidden cursor-pointer shadow-inner"
                            onClick={(e) => {
                              const rect = e.currentTarget.getBoundingClientRect();
                              const x = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
                              const percentage = Math.round((x / rect.width) * 100);
                              updateMistakeDifficulty(mistake.id, percentage);
                            }}
                            title="Click to set difficulty percentage"
                          >
                            <div 
                              className="absolute top-0 left-0 h-full bg-gradient-to-r from-amber-300 to-rose-400 transition-all duration-300 ease-out"
                              style={{ width: `${mistake.difficulty || 0}%` }} 
                            />
                          </div>
                          <span className="text-xs font-bold text-stone-600 w-8 text-right">{mistake.difficulty || 0}%</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center gap-1 text-xs text-stone-400">
                            <Clock size={12} />
                            {mistake.date}
                          </span>
                          <select
                            value={mistake.status}
                            onChange={(e) => updateMistakeStatus(mistake.id, e.target.value)}
                            className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-medium border cursor-pointer outline-none appearance-none pr-7 relative ${
                              mistake.status === 'Completed' || mistake.status === 'Mastered'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200' 
                                : mistake.status === 'In Progress'
                                ? 'bg-blue-50 text-blue-700 border-blue-200'
                                : mistake.status === 'Needs More Info'
                                ? 'bg-purple-50 text-purple-700 border-purple-200'
                                : 'bg-amber-50 text-amber-700 border-amber-200'
                            }`}
                            style={{
                              backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24' stroke='%236b7280' stroke-width='2'%3E%3Cpath stroke-linecap='round' stroke-linejoin='round' d='M19 9l-7 7-7-7'%3E%3C/path%3E%3C/svg%3E")`,
                              backgroundRepeat: 'no-repeat',
                              backgroundPosition: 'right 0.5rem center',
                              backgroundSize: '1em 1em',
                            }}
                          >
                            <option value="Needs Review">Needs Review</option>
                            <option value="In Progress">In Progress</option>
                            <option value="Needs More Info">Needs More Info</option>
                            <option value="Completed">Completed</option>
                            <option value="Mastered">Mastered</option>
                          </select>
                          <div className="flex items-center gap-1 ml-2 border-l border-rose-200 pl-3">
                            <button
                              onClick={() => handleEditMistake(mistake)}
                              className="p-1.5 text-stone-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors"
                              title="Edit Mistake"
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              onClick={() => handleDeleteMistake(mistake.id)}
                              className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                              title="Delete Mistake"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Card Body */}
                    {editingMistakeId === mistake.id ? (
                      <div className="p-6 space-y-4 rounded-b-xl bg-rose-50/30">
                        <div>
                          <label className="block text-xs font-semibold text-stone-500 uppercase tracking-wider mb-1">Topic</label>
                          <input
                            type="text"
                            value={editForm.topic}
                            onChange={(e) => setEditForm({...editForm, topic: e.target.value})}
                            className="w-full px-3 py-2 border border-stone-200 rounded-lg focus:ring-2 focus:ring-rose-500 outline-none text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-stone-500 uppercase tracking-wider mb-1">Question</label>
                          <textarea
                            value={editForm.question}
                            onChange={(e) => setEditForm({...editForm, question: e.target.value})}
                            className="w-full px-3 py-2 border border-stone-200 rounded-lg focus:ring-2 focus:ring-rose-500 outline-none text-sm min-h-[80px]"
                          />
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs font-semibold text-stone-500 uppercase tracking-wider mb-1">My Answer</label>
                            <textarea
                              value={editForm.myAnswer}
                              onChange={(e) => setEditForm({...editForm, myAnswer: e.target.value})}
                              className="w-full px-3 py-2 border border-stone-200 rounded-lg focus:ring-2 focus:ring-rose-500 outline-none text-sm font-mono min-h-[80px]"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-stone-500 uppercase tracking-wider mb-1">Correct Answer</label>
                            <textarea
                              value={editForm.correctAnswer}
                              onChange={(e) => setEditForm({...editForm, correctAnswer: e.target.value})}
                              className="w-full px-3 py-2 border border-stone-200 rounded-lg focus:ring-2 focus:ring-rose-500 outline-none text-sm font-mono min-h-[80px]"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-stone-500 uppercase tracking-wider mb-1">Explanation</label>
                          <textarea
                            value={editForm.explanation}
                            onChange={(e) => setEditForm({...editForm, explanation: e.target.value})}
                            className="w-full px-3 py-2 border border-stone-200 rounded-lg focus:ring-2 focus:ring-rose-500 outline-none text-sm min-h-[80px]"
                          />
                        </div>
                        <div className="flex justify-end gap-2 pt-2">
                          <button
                            onClick={() => setEditingMistakeId(null)}
                            className="px-4 py-2 text-sm font-medium text-stone-600 hover:bg-stone-100 rounded-lg transition-colors"
                          >
                            Cancel
                          </button>
                          <button
                            onClick={() => handleSaveEditMistake(mistake.id)}
                            className="px-4 py-2 text-sm font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors flex items-center gap-2"
                          >
                            <Check size={16} />
                            Save Changes
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="p-6 space-y-6 rounded-b-xl">
                        {/* Question */}
                      <div>
                        <h3 className="text-sm font-semibold text-pink-400 uppercase tracking-wider mb-2">The Question</h3>
                        <p className="text-lg font-medium text-stone-800">{mistake.question}</p>
                      </div>

                      {/* Answers Grid */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {/* My Answer */}
                        <div className="bg-red-50/50 border border-red-100 rounded-lg p-4">
                          <div className="flex items-center gap-2 mb-2 text-red-700">
                            <XCircle size={16} />
                            <h4 className="text-sm font-semibold">My Answer</h4>
                          </div>
                          <p className="text-stone-700 font-mono text-sm">{mistake.myAnswer}</p>
                        </div>

                        {/* Correct Answer */}
                        <div className="bg-emerald-50/50 border border-emerald-100 rounded-lg p-4">
                          <div className="flex items-center gap-2 mb-2 text-emerald-700">
                            <CheckCircle2 size={16} />
                            <h4 className="text-sm font-semibold">Correct Answer</h4>
                          </div>
                          <p className="text-stone-700 font-mono text-sm">{mistake.correctAnswer}</p>
                        </div>
                      </div>

                      {/* Explanation */}
                      <div className="bg-blue-50/50 border border-blue-100 rounded-lg p-4">
                        <div className="flex items-center gap-2 mb-2 text-blue-700">
                          <AlertCircle size={16} />
                          <h4 className="text-sm font-semibold">AI Explanation</h4>
                        </div>
                        <p className="text-stone-700 text-sm leading-relaxed">
                          {mistake.explanation}
                        </p>
                      </div>

                      {/* My Notes */}
                      <div className="bg-yellow-50/50 border border-yellow-100 rounded-lg p-4">
                        <div className="flex items-center justify-between mb-2 text-yellow-800">
                          <div className="flex items-center gap-2">
                            <Pencil size={16} />
                            <h4 className="text-sm font-semibold">My Notes</h4>
                          </div>
                          {mistake.note && editingNoteId !== mistake.id && (
                            <button onClick={() => { setEditingNoteId(mistake.id); setNoteInput(mistake.note || ''); }} className="text-yellow-600 hover:text-yellow-800 transition-colors">
                              <Pencil size={14} />
                            </button>
                          )}
                        </div>
                        
                        {editingNoteId === mistake.id ? (
                          <div className="mt-2">
                            <textarea
                              value={noteInput}
                              onChange={(e) => setNoteInput(e.target.value)}
                              className="w-full p-3 text-sm border border-yellow-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-yellow-400 resize-none"
                              rows={3}
                              placeholder="Write your personal notes here..."
                            />
                            <div className="flex justify-end gap-2 mt-2">
                              <button onClick={() => setEditingNoteId(null)} className="px-3 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-100 rounded-md transition-colors">Cancel</button>
                              <button onClick={() => handleSaveNote(mistake.id)} className="px-3 py-1.5 text-xs font-medium text-white bg-yellow-600 hover:bg-yellow-700 rounded-md transition-colors">Save Note</button>
                            </div>
                          </div>
                        ) : mistake.note ? (
                          <p className="text-stone-700 text-sm leading-relaxed whitespace-pre-wrap">
                            {mistake.note}
                          </p>
                        ) : (
                          <button 
                            onClick={() => { setEditingNoteId(mistake.id); setNoteInput(''); }}
                            className="flex items-center gap-1.5 text-sm text-yellow-700 hover:text-yellow-800 font-medium mt-1 transition-colors"
                          >
                            <Plus size={16} />
                            Add a personal note
                          </button>
                        )}
                      </div>

                      {/* Media Notes Grid */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-rose-100">
                        {/* Voice Note Section */}
                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <h4 className="text-sm font-semibold text-stone-700 flex items-center gap-2">
                              <Mic size={16} className="text-pink-500" />
                              Voice Explanation
                            </h4>
                          </div>
                          
                          {mistake.audioUrl ? (
                            <div className="flex items-center gap-4 bg-rose-50/50 p-3 rounded-lg border border-rose-100">
                              <audio controls src={mistake.audioUrl} className="h-10 w-full max-w-md" />
                              <button 
                                onClick={() => handleDeleteAudio(mistake.id)}
                                className="p-2 text-rose-400 hover:text-red-500 hover:bg-rose-100 rounded-lg transition-colors"
                                title="Delete voice note"
                              >
                                <Trash2 size={18} />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-4 bg-stone-50 p-3 rounded-lg border border-stone-100 h-[66px]">
                              <p className="text-xs text-stone-500">Record yourself explaining the solution.</p>
                              <VoiceRecorder onSave={(url) => handleSaveAudio(mistake.id, url)} />
                            </div>
                          )}
                        </div>

                        {/* Video Note Section */}
                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <h4 className="text-sm font-semibold text-stone-700 flex items-center gap-2">
                              <Video size={16} className="text-indigo-500" />
                              Video Explanation
                            </h4>
                            {mistake.videoUrl && (
                              <button 
                                onClick={() => handleDeleteVideo(mistake.id)}
                                className="text-rose-400 hover:text-red-500 transition-colors"
                                title="Delete video note"
                              >
                                <Trash2 size={16} />
                              </button>
                            )}
                          </div>
                          
                          {mistake.videoUrl ? (
                            <div className="bg-indigo-50/50 p-2 rounded-lg border border-indigo-100">
                              <video controls src={mistake.videoUrl} className="w-full rounded-md max-h-48 object-contain bg-black" />
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-4 bg-stone-50 p-3 rounded-lg border border-stone-100 h-[66px]">
                              <p className="text-xs text-stone-500">Upload or record a video explanation.</p>
                              <input
                                type="file"
                                accept="video/*"
                                capture="environment"
                                id={`video-upload-${mistake.id}`}
                                className="hidden"
                                onChange={(e) => handleVideoUpload(mistake.id, e)}
                              />
                              <label
                                htmlFor={`video-upload-${mistake.id}`}
                                className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium bg-indigo-100 text-indigo-700 hover:bg-indigo-200 transition-colors cursor-pointer whitespace-nowrap"
                              >
                                <Video size={14} />
                                Add Video
                              </label>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ))}
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
