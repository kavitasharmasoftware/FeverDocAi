import React, { useState, useRef, useCallback, useEffect } from 'react';
import { liveDiagnosisTools, liveDiagnosisSystemInstruction, getAiClient, analyzeMedicalImage } from '../services/geminiService';
import type { PatientData, FeverFusionModality, MedicalVisionAnalysis } from '../types';
import * as AudioUtils from '../utils/audio';
import { blobToBase64 } from '../utils/image';
import { BotIcon, XIcon, VideoIcon, AlertTriangleIcon, CameraIcon, WaveformIcon, StethoscopeIcon, ScanSearchIcon } from './icons';
import { Modality, LiveServerMessage } from '@google/genai';

type ModalityCapture = FeverFusionModality | 'rdtPhoto';

interface LiveConsultationPageProps {
    onEndConsultationWithData: (data: PatientData) => void;
    onEndConsultation: () => void;
}

type PermissionState = 'pending' | 'granted' | 'denied';

const AUTO_CAPTURE_DELAY_MS = 2000; // 2 seconds for user to position subject

const LiveConsultationPage: React.FC<LiveConsultationPageProps> = ({ onEndConsultationWithData, onEndConsultation }) => {
    const [permissionState, setPermissionState] = useState<PermissionState>('pending');
    const [isSessionActive, setIsSessionActive] = useState(false);
    const [statusMessage, setStatusMessage] = useState('Ready to start consultation.');
    const [aiInstruction, setAiInstruction] = useState('');
    const [currentAiSpeechChunk, setCurrentAiSpeechChunk] = useState('');
    const [userTranscription, setUserTranscription] = useState('');
    const [isCapturing, setIsCapturing] = useState<string | null>(null); // e.g., "Detecting Rash...", "Captured Rash!"
    const [isAiSpeaking, setIsAiSpeaking] = useState(false);
    const [recordingProgress, setRecordingProgress] = useState(0);
    const [isAnalyzing, setIsAnalyzing] = useState<FeverFusionModality | null>(null);
    const [reportToView, setReportToView] = useState<MedicalVisionAnalysis | null>(null);

    const videoRef = useRef<HTMLVideoElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const sessionPromiseRef = useRef<ReturnType<ReturnType<typeof getAiClient>['live']['connect']> | null>(null);
    const audioContextRef = useRef<{ input: AudioContext; output: AudioContext } | null>(null);
    const streamRef = useRef<MediaStream | null>(null);
    const processorRef = useRef<ScriptProcessorNode | null>(null);
    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const progressIntervalRef = useRef<number | null>(null);
    const autoCaptureTimeoutRef = useRef<number | null>(null); // Ref for auto-capture timeout

    const [collectedVerbalData, setCollectedVerbalData] = useState<Partial<PatientData>>({
        age: '', gender: '', symptoms: '', additionalSymptoms: '', pastMedicalHistory: '', feverDays: '',
        temperature: '', rdtResult: '', location: '', season: '', travel: '',
        cvConfidence: '85', // Default, can be overridden by CV data
        selfReportedSymptoms: '', // New field
        symptomDuration: '', // New field
    });
    const [capturedData, setCapturedData] = useState<Partial<PatientData>>({}); // For multimodal captures
    const [visionLabReports, setVisionLabReports] = useState<Partial<Record<FeverFusionModality, MedicalVisionAnalysis>>>({});
    const [capturedPreviews, setCapturedPreviews] = useState<Partial<Record<ModalityCapture, string>>>({});
    const evidenceBarOrder: ModalityCapture[] = ['rashPhoto', 'tonguePhoto', 'eyePhoto', 'palmPhoto', 'nailPhoto', 'coughAudio', 'rdtPhoto'];
    
    // Hardcoded / Simulated Thermal and Computer Vision Data (as provided in the prompt)
    const simulatedThermalAndCVData: Partial<PatientData> = {
        thermalForeheadTemp: 101.3,
        thermalMaxTempZone: 'between eyes',
        thermalSymmetry: 'mostly balanced',
        thermalAmbientTemp: 76,
        cvFacialPallor: 'detected',
        cvEyeRedness: 'detected',
        cvSweat: 'moderate',
        cvRespirationRate: 'elevated',
        cvPosture: 'slightly hunched, low energy',
        cvAgeEstimate: 24,
        cvGender: 'male',
    };

    const performCapture = useCallback(async (modality: ModalityCapture, callId: string, callName: string) => {
        const videoEl = videoRef.current;
        const canvasEl = canvasRef.current;
        if (!videoEl || !canvasEl) return;
        
        const ctx = canvasEl.getContext('2d');
        if (!ctx) return;
        
        canvasEl.width = videoEl.videoWidth;
        canvasEl.height = videoEl.videoHeight;
        ctx.drawImage(videoEl, 0, 0, videoEl.videoWidth, videoEl.videoHeight);
        
        const dataUrl = canvasEl.toDataURL('image/jpeg', 0.8);
        const base64 = dataUrl.split(',')[1];
        
        const keyToUpdate = modality === 'rdtPhoto' ? 'photo' : modality;
        
        setCapturedData(prev => ({...prev, [keyToUpdate]: { base64, mimeType: 'image/jpeg' }}));
        setCapturedPreviews(prev => ({...prev, [modality]: dataUrl}));
        setStatusMessage(`Captured ${modality.replace('Photo', '')}!`);
        setIsCapturing(`Captured ${modality.replace('Photo', '')}!`);
        setTimeout(() => setIsCapturing(null), 1000); // Clear capture message after a brief display
        
        sessionPromiseRef.current?.then(session => {
             session.sendToolResponse({
                functionResponses: { id: callId, name: callName, response: { result: `Successfully captured ${modality.replace('Photo', '')}.` } }
            });
        });
    }, []);
    
    const handleManualAnalysisRequest = useCallback(async (modality: FeverFusionModality) => {
      const imageData = capturedData[modality];
      if (!imageData) {
        setStatusMessage(`Cannot analyze ${modality} - no image captured.`);
        return;
      }

      setIsAnalyzing(modality);
      setStatusMessage(`Sending ${modality.replace('Photo', '')} to Vision Lab...`);
      try {
        const analysisResult = await analyzeMedicalImage({ base64: imageData.base64, mimeType: imageData.mimeType });
        setVisionLabReports(prev => ({ ...prev, [modality]: analysisResult }));
        setReportToView(analysisResult); // Show report immediately
        setStatusMessage(`Vision Lab analysis complete for ${modality.replace('Photo', '')}.`);
      } catch (error) {
        console.error(`Error analyzing ${modality}:`, error);
        setStatusMessage(`Error during analysis for ${modality}.`);
      } finally {
        setIsAnalyzing(null);
      }
    }, [capturedData]);

    const handleCaptureFrame = useCallback((modality: ModalityCapture, callId: string, callName: string) => {
        setStatusMessage(`Detecting ${modality.replace('Photo', '')}... Please hold steady.`);
        setIsCapturing(`Detecting ${modality.replace('Photo', '')}...`);

        if (autoCaptureTimeoutRef.current) {
            clearTimeout(autoCaptureTimeoutRef.current);
        }
        
        autoCaptureTimeoutRef.current = window.setTimeout(() => {
            performCapture(modality, callId, callName);
        }, AUTO_CAPTURE_DELAY_MS);

    }, [performCapture]);
    
    const handleRecordCough = useCallback(async (callId: string, callName: string) => {
        if (!streamRef.current) return;
        
        setStatusMessage("Recording cough for 5s...");
        setIsCapturing("Recording cough...");
        setRecordingProgress(0);

        if (progressIntervalRef.current) clearInterval(progressIntervalRef.current);
        progressIntervalRef.current = window.setInterval(() => {
            setRecordingProgress(prev => {
                if (prev >= 100) {
                    if (progressIntervalRef.current) clearInterval(progressIntervalRef.current);
                    return 100;
                }
                return prev + 2; // 100% over 5 seconds (50 * 100ms intervals)
            });
        }, 100);
        
        mediaRecorderRef.current = new MediaRecorder(streamRef.current);
        const audioChunks: Blob[] = [];
        mediaRecorderRef.current.ondataavailable = (event) => audioChunks.push(event.data);
        
        mediaRecorderRef.current.onstop = async () => {
            if (progressIntervalRef.current) clearInterval(progressIntervalRef.current);
            setRecordingProgress(0);

            const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
            const base64 = await blobToBase64(audioBlob);
            setCapturedData(prev => ({...prev, coughAudio: { base64, mimeType: audioBlob.type }}));
            setCapturedPreviews(prev => ({...prev, coughAudio: 'recorded'}));
            setIsCapturing(null);

            sessionPromiseRef.current?.then(session => {
                session.sendToolResponse({
                    functionResponses: { id: callId, name: callName, response: { result: "Successfully recorded cough audio." } }
                });
            });
        };

        mediaRecorderRef.current.start();
        setTimeout(() => {
             mediaRecorderRef.current?.stop();
        }, 5000);

    }, []);

    const stopSession = useCallback(() => {
        sessionPromiseRef.current?.then(session => session.close());
    }, []);

    const startSession = useCallback(async () => {
        if (isSessionActive) return;
        setStatusMessage('Requesting permissions...');
        try {
            const ai = getAiClient();

            const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
            streamRef.current = stream;
            if (videoRef.current) videoRef.current.srcObject = stream;
            setPermissionState('granted');
            setStatusMessage('Starting session...');
            setIsSessionActive(true);

            const currentChunkRef = { current: '' };
            const inputBufferRef = { current: '' };
            
            const inputAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
            const outputAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
            audioContextRef.current = { input: inputAudioContext, output: outputAudioContext };
            
            let nextStartTime = 0;
            const sources = new Set<AudioBufferSourceNode>();

            sessionPromiseRef.current = ai.live.connect({
                model: 'gemini-2.5-flash-native-audio-preview-09-2025',
                config: {
                    systemInstruction: liveDiagnosisSystemInstruction,
                    responseModalities: [Modality.AUDIO],
                    inputAudioTranscription: {},
                    outputAudioTranscription: {},
                    tools: [liveDiagnosisTools],
                },
                callbacks: {
                    onopen: () => {
                        setStatusMessage('Connected. AI is ready to talk.');
                        const source = inputAudioContext.createMediaStreamSource(stream);
                        const scriptProcessor = inputAudioContext.createScriptProcessor(4096, 1, 1);
                        processorRef.current = scriptProcessor;

                        scriptProcessor.onaudioprocess = (audioProcessingEvent) => {
                            const inputData = audioProcessingEvent.inputBuffer.getChannelData(0);
                            const pcmBlob = {
                                data: AudioUtils.encode(new Uint8Array(new Int16Array(inputData.map(x => x * 32768)).buffer)),
                                mimeType: 'audio/pcm;rate=16000',
                            };
                            sessionPromiseRef.current?.then((session) => session.sendRealtimeInput({ media: pcmBlob }));
                        };
                        source.connect(scriptProcessor);
                        scriptProcessor.connect(inputAudioContext.destination);
                    },
                    onmessage: async (message: LiveServerMessage) => {
                        if (message.serverContent?.outputTranscription) {
                            currentChunkRef.current += message.serverContent.outputTranscription.text;
                            setCurrentAiSpeechChunk(currentChunkRef.current);
                        }
                        if (message.serverContent?.inputTranscription) {
                            inputBufferRef.current += message.serverContent.inputTranscription.text;
                            setUserTranscription(inputBufferRef.current);
                        }
                        
                        if (message.serverContent?.turnComplete) {
                           setAiInstruction(currentChunkRef.current);
                           setCurrentAiSpeechChunk('');
                           currentChunkRef.current = '';
                           setUserTranscription('');
                           inputBufferRef.current = ''; // Clear user input buffer on turn complete
                        }

                        if (message.toolCall?.functionCalls) {
                            for (const fc of message.toolCall.functionCalls) {
                                switch(fc.name) {
                                    case 'captureFrameFor':
                                        handleCaptureFrame(fc.args.modality as ModalityCapture, fc.id, fc.name);
                                        break;
                                    case 'recordCoughSample':
                                        handleRecordCough(fc.id, fc.name);
                                        break;
                                    case 'triggerDiagnosis':
                                        stopSession();
                                        onEndConsultationWithData({ 
                                            ...collectedVerbalData, 
                                            ...capturedData, 
                                            ...simulatedThermalAndCVData,
                                            visionLabReports,
                                            ...(fc.args as Partial<PatientData>)
                                        } as PatientData);
                                        break;
                                    default:
                                        console.warn(`Unknown function call: ${fc.name}`);
                                }
                            }
                        }

                        const audioData = message.serverContent?.modelTurn?.parts?.[0]?.inlineData?.data;
                        if (audioData) {
                            nextStartTime = Math.max(nextStartTime, outputAudioContext.currentTime);
                            try {
                                const audioBuffer = await AudioUtils.decodeAudioData(AudioUtils.decode(audioData), outputAudioContext, 24000, 1);
                                const source = outputAudioContext.createBufferSource();
                                source.buffer = audioBuffer;
                                source.connect(outputAudioContext.destination);
                                source.addEventListener('ended', () => {
                                    sources.delete(source);
                                    if (sources.size === 0) setIsAiSpeaking(false);
                                });
                                source.start(nextStartTime);
                                nextStartTime += audioBuffer.duration;
                                sources.add(source);
                                setIsAiSpeaking(true);
                            } catch (decodeError) {
                                console.error("Error decoding audio data:", decodeError);
                            }
                        }
                        
                        const interrupted = message.serverContent?.interrupted;
                        if (interrupted) {
                            for (const source of sources.values()) {
                                source.stop();
                                sources.delete(source);
                            }
                            nextStartTime = 0;
                            setIsAiSpeaking(false);
                        }
                    },
                    onclose: (e: CloseEvent) => {
                        setStatusMessage('Session ended.');
                        setIsSessionActive(false);
                        setPermissionState('pending');
                        setIsAiSpeaking(false);
                        console.debug('Live session closed:', e);
                        if (audioContextRef.current) {
                            if (audioContextRef.current.input.state !== 'closed') audioContextRef.current.input.close();
                            if (audioContextRef.current.output.state !== 'closed') audioContextRef.current.output.close();
                            audioContextRef.current = null;
                        }
                        streamRef.current?.getTracks().forEach(track => track.stop());
                        if (videoRef.current) videoRef.current.srcObject = null;
                        processorRef.current?.disconnect();
                        if (autoCaptureTimeoutRef.current) {
                            clearTimeout(autoCaptureTimeoutRef.current);
                        }
                    },
                    onerror: (e: any) => {
                        console.error('Live session error:', e);
                        
                        let errorMessage = "An unknown error occurred during the live session.";
                        
                        if (e.message) {
                            if (e.message.toLowerCase().includes('network')) {
                                errorMessage = "A network error occurred and the session was disconnected. Please check your internet connection and try again.";
                            } else {
                                errorMessage = e.message;
                            }
                        } else if (e instanceof CloseEvent) {
                            errorMessage = `The connection was closed unexpectedly (Code: ${e.code}). This may be due to a network issue.`;
                        }
                        
                        setStatusMessage(`Session failed: ${errorMessage}`);
                        setIsSessionActive(false);
                        setIsAiSpeaking(false);
                        if (audioContextRef.current) {
                            if (audioContextRef.current.input.state !== 'closed') audioContextRef.current.input.close();
                            if (audioContextRef.current.output.state !== 'closed') audioContextRef.current.output.close();
                            audioContextRef.current = null;
                        }
                        streamRef.current?.getTracks().forEach(track => track.stop());
                        if (videoRef.current) videoRef.current.srcObject = null;
                        processorRef.current?.disconnect();
                         if (autoCaptureTimeoutRef.current) {
                            clearTimeout(autoCaptureTimeoutRef.current);
                        }
                    }
                }
            });
        } catch (error: any) {
            console.error("Failed to start session:", error);
            let userMessage = "An unexpected error occurred while starting the session.";

            // Specific error handling based on error.name
            switch (error.name) {
                case 'NotAllowedError':
                case 'PermissionDeniedError':
                    userMessage = "Permission Denied: Camera and microphone access was denied. Please go to your browser's settings, allow access for this site, and try again.";
                    break;
                case 'NotFoundError':
                    userMessage = "Device Not Found: No camera or microphone was found. Please ensure your devices are connected properly and enabled.";
                    break;
                case 'NotReadableError':
                case 'TrackStartError':
                case 'AbortError': // AbortError can also be caused by device issues
                    userMessage = "Device In Use or Hardware Error: Your camera or microphone could not be accessed. It might be in use by another application (e.g., Zoom, Skype, another browser tab). Please close any other apps using these devices and try again.";
                    break;
                default:
                    // Fallback for network errors or other unexpected issues
                    if (error.message && error.message.toLowerCase().includes('network')) {
                        userMessage = "A network error occurred. Please check your internet connection and try again.";
                    } else if (error.message && error.message.includes("API_KEY")) {
                        userMessage = error.message; // Pass through specific API key errors
                    } else {
                        userMessage = `An unexpected technical issue occurred: ${error.message || 'Unknown error'}. Please try again.`;
                    }
                    break;
            }
            
            setStatusMessage(userMessage);
            setPermissionState('denied');
            setIsSessionActive(false);
        }
    }, [isSessionActive, onEndConsultationWithData, collectedVerbalData, capturedData, simulatedThermalAndCVData, visionLabReports, handleCaptureFrame, handleRecordCough, handleManualAnalysisRequest, stopSession]);

    useEffect(() => {
        return () => {
            if (isSessionActive) stopSession();
            if (progressIntervalRef.current) clearInterval(progressIntervalRef.current);
            if (autoCaptureTimeoutRef.current) clearTimeout(autoCaptureTimeoutRef.current);
        };
    }, [isSessionActive, stopSession]);

    const renderPreflightChecks = () => (
        <div className="flex flex-col items-center justify-center h-full text-center text-white bg-black/50 p-6 rounded-lg">
            <VideoIcon className="w-16 h-16 mb-4 text-teal-300"/>
            <h2 className="text-3xl font-bold mb-2">Live AI Diagnostic</h2>
            <p className="max-w-md mb-8 text-slate-300">The AI will guide you to capture patient symptoms directly via video for a live diagnosis. Allow camera and microphone access. Ensure your API key is set in the environment variables.</p>
            <button onClick={startSession} className="px-8 py-3 border border-transparent rounded-md shadow-sm text-lg font-medium text-white bg-teal-500 hover:bg-teal-600 transform hover:scale-105">Start Video Diagnosis</button>
        </div>
    );
    
    interface EvidenceItemProps {
        modality: ModalityCapture;
        preview: string | undefined;
        report: MedicalVisionAnalysis | undefined;
        isAnalyzing: boolean;
        onAnalyze: () => void;
        onViewReport: () => void;
    }

    const EvidenceItem: React.FC<EvidenceItemProps> = ({ modality, preview, report, isAnalyzing, onAnalyze, onViewReport }) => {
        const isClinicalImage = modality !== 'coughAudio' && modality !== 'rdtPhoto';

        return (
            <div className="flex flex-col items-center gap-1 w-24 text-center">
                <div className={`relative w-20 h-20 rounded-lg flex items-center justify-center border-2 ${preview ? 'border-teal-400' : 'border-slate-500 border-dashed'} bg-black/30`}>
                    {preview === 'recorded' ? <WaveformIcon className="w-8 h-8 text-teal-300" /> :
                     preview ? <img src={preview} alt={`${modality} preview`} className="w-full h-full object-cover rounded-md" /> :
                     modality === 'coughAudio' ? <WaveformIcon className="w-8 h-8 text-slate-400" /> :
                     <CameraIcon className="w-8 h-8 text-slate-400" />}
                     {report && (
                        <div className="absolute -top-1 -right-1 bg-cyan-500 p-1 rounded-full border-2 border-black">
                            <ScanSearchIcon className="w-3 h-3 text-white" />
                        </div>
                     )}
                </div>
                <p className="text-xs font-medium text-white truncate w-full">{modality.replace('Photo', '').replace('coughAudio', 'Cough')}</p>
                 {isClinicalImage && preview && (
                    <div className="h-5">
                      {report ? (
                        <button onClick={onViewReport} className="text-xs text-cyan-300 hover:underline">View Report</button>
                      ) : isAnalyzing ? (
                        <p className="text-xs text-yellow-300 animate-pulse">Analyzing...</p>
                      ) : (
                        <button onClick={onAnalyze} className="text-xs text-yellow-400 hover:underline">Analyze</button>
                      )}
                    </div>
                  )}
            </div>
        );
    };
    
    const ReportModal = () => {
      if (!reportToView) return null;
      
      return (
        <div className="absolute inset-0 bg-black/70 z-40 flex items-center justify-center p-4 backdrop-blur-sm" onClick={() => setReportToView(null)}>
          <div className="w-full max-w-md bg-slate-100 rounded-lg shadow-xl p-6 space-y-4 animate-fadeInUp" onClick={e => e.stopPropagation()}>
             <div className="flex justify-between items-center">
                <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
                    <ScanSearchIcon className="w-6 h-6 text-cyan-500"/>
                    Vision Lab Report
                </h2>
                <button onClick={() => setReportToView(null)} className="p-1 rounded-full hover:bg-slate-200">
                    <XIcon className="w-5 h-5 text-slate-600"/>
                </button>
             </div>
              <div>
                  <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wider">Visual Observations</h3>
                  <p className="text-slate-800 mt-1">{reportToView.visual_observations}</p>
              </div>
              <div>
                  <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wider">Potential Conditions</h3>
                  <ul className="list-disc list-inside mt-2 text-slate-700 space-y-1">
                      {reportToView.potential_conditions.map((condition, index) => <li key={index}>{condition}</li>)}
                  </ul>
              </div>
              <div>
                  <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wider">Confidence & Notes</h3>
                  <p className="text-slate-800 mt-1">{reportToView.confidence_notes}</p>
              </div>
              <div className="bg-amber-50 p-3 rounded-lg mt-4">
                  <p className="text-xs text-amber-900 font-semibold">{reportToView.disclaimer}</p>
              </div>
          </div>
        </div>
      )
    };

    const renderContent = () => {
        if (permissionState === 'pending') return renderPreflightChecks();
        if (permissionState === 'denied') return (
            <div className="flex flex-col items-center justify-center h-full text-center text-white bg-black/50 p-6 rounded-lg">
                <AlertTriangleIcon className="w-16 h-16 mb-4 text-red-400"/>
                <h2 className="text-3xl font-bold mb-2 text-red-400">Failed to Start</h2>
                <p className="max-w-md mb-8 text-slate-300">{statusMessage}</p>
                <button onClick={startSession} className="px-8 py-3 bg-slate-500 hover:bg-slate-600 rounded-md text-white">Try Again</button>
            </div>
        );

        return (
            <>
                <ReportModal />
                {isCapturing && (
                    <div className="absolute inset-0 bg-black/70 z-40 flex flex-col items-center justify-center backdrop-blur-sm p-4">
                        <p className="text-2xl font-bold text-white bg-black/50 px-4 py-2 rounded-lg animate-pulse">{isCapturing}</p>
                        {recordingProgress > 0 && (
                            <div className="w-full max-w-sm mt-4">
                                <div className="w-full bg-slate-600 rounded-full h-2.5">
                                    <div className="bg-teal-400 h-2.5 rounded-full transition-all duration-100 ease-linear" style={{ width: `${recordingProgress}%` }}></div>
                                </div>
                            </div>
                        )}
                    </div>
                )}
                <header className="absolute top-4 left-4 right-4 z-30 p-3 rounded-lg bg-black/50 backdrop-blur-sm">
                    <div className="flex items-center gap-3">
                        <div className="relative">
                            <StethoscopeIcon className={`w-8 h-8 text-teal-300 ${isSessionActive ? 'animate-pulse-soft' : ''}`}/>
                            {isAiSpeaking && (
                                <span className="absolute top-0 right-0 block h-3 w-3 rounded-full bg-green-400 ring-2 ring-black/50 animate-pulse"></span>
                            )}
                        </div>
                        <div>
                            <h2 className="text-lg font-bold text-white">AI Doctor</h2>
                            <p className={`text-sm transition-colors duration-300 ${isAiSpeaking ? 'text-green-200' : 'text-slate-200'}`}>
                                {aiInstruction || currentAiSpeechChunk || statusMessage}
                                {currentAiSpeechChunk && <span className="ml-1 animate-pulse">...</span>}
                            </p>
                        </div>
                    </div>
                     {userTranscription && (
                        <div className="mt-2 text-right">
                            <p className="text-sm text-teal-100 italic">You: {userTranscription}<span className="ml-1 animate-pulse">...</span></p>
                        </div>
                    )}
                </header>
                
                <footer className="absolute bottom-0 left-0 right-0 z-30 p-4 bg-gradient-to-t from-black/80 via-black/50 to-transparent">
                     <div className="p-2 rounded-lg bg-black/50 backdrop-blur-sm">
                        <p className="text-sm font-semibold text-slate-300 mb-2 px-2">Captured Evidence</p>
                        <div className="flex justify-center items-start gap-2 overflow-x-auto pb-1">
                           {evidenceBarOrder.map(key => (
                               <EvidenceItem
                                   key={key}
                                   modality={key}
                                   preview={capturedPreviews[key]}
                                   report={visionLabReports[key as FeverFusionModality]}
                                   isAnalyzing={isAnalyzing === key}
                                   onAnalyze={() => handleManualAnalysisRequest(key as FeverFusionModality)}
                                   onViewReport={() => setReportToView(visionLabReports[key as FeverFusionModality]!)}
                               />
                           ))}
                        </div>
                    </div>
                    <button 
                        onClick={() => { stopSession(); onEndConsultation(); }}
                        className="w-full flex items-center justify-center gap-3 mt-4 py-3 rounded-lg font-semibold text-white bg-red-500 hover:bg-red-600 transform hover:scale-105"
                    >
                        <XIcon className="w-6 h-6" />
                        End Consultation
                    </button>
                </footer>
            </>
        );
    };
    
    return (
        <div className="fixed inset-0 bg-slate-900 z-50 flex flex-col animate-fadeInUp">
            <video ref={videoRef} autoPlay playsInline muted className="absolute top-0 left-0 w-full h-full object-cover z-0"></video>
            <canvas ref={canvasRef} className="hidden"></canvas>
            <div className="absolute top-0 left-0 w-full h-full bg-black/50 z-10"></div>
            
            <div className="relative z-20 flex flex-col h-full">
                {renderContent()}
            </div>
        </div>
    );
};

export default LiveConsultationPage;