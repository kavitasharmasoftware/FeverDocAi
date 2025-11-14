import React, { useState, useCallback } from 'react';
import { ArrowLeftIcon, ScanSearchIcon, UploadCloudIcon, BotIcon } from './icons';
import { fileToBase64 } from '../utils/image';
import { analyzeMedicalImage } from '../services/geminiService';
import type { MedicalVisionAnalysis } from '../types';
import Spinner from './Spinner';

interface MedicalVisionPageProps {
  onGoBack: () => void;
}

const MedicalVisionPage: React.FC<MedicalVisionPageProps> = ({ onGoBack }) => {
    const [imageFile, setImageFile] = useState<File | null>(null);
    const [imagePreview, setImagePreview] = useState<string | null>(null);
    const [symptomText, setSymptomText] = useState('');
    const [analysis, setAnalysis] = useState<MedicalVisionAnalysis | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            const file = e.target.files[0];
            setImageFile(file);
            setImagePreview(URL.createObjectURL(file));
            setAnalysis(null);
            setError(null);
        }
    };

    const handleAnalyze = useCallback(async () => {
        if (!imageFile) return;
        setIsLoading(true);
        setError(null);
        setAnalysis(null);
        try {
            const base64 = await fileToBase64(imageFile);
            const result = await analyzeMedicalImage({ base64, mimeType: imageFile.type }, symptomText);
            setAnalysis(result);
        } catch (err: unknown) {
            console.error("Medical vision analysis error:", err);
            const errorMessage = err instanceof Error ? err.message : "An unknown error occurred.";
            setError(`Failed to analyze image: ${errorMessage}`);
        } finally {
            setIsLoading(false);
        }
    }, [imageFile, symptomText]);
    
    const inputStyles = "w-full px-3 py-2 bg-slate-50 text-slate-800 border border-slate-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500 placeholder-slate-400 transition-all duration-200";

    return (
        <div className="w-full max-w-4xl mx-auto bg-white/60 backdrop-blur-sm p-6 sm:p-8 rounded-2xl shadow-lg border border-slate-200 animate-fadeInUp">
            <div className="flex items-center justify-between mb-6">
                <button onClick={onGoBack} className="flex items-center text-slate-600 hover:text-slate-800 transition-colors">
                    <ArrowLeftIcon className="w-5 h-5 mr-2" />
                    <span className="font-medium">Back to Home</span>
                </button>
                <div className="flex items-center">
                    <ScanSearchIcon className="w-8 h-8 text-cyan-500" />
                    <h1 className="text-3xl font-bold text-slate-800 ml-3">Medical Vision Lab</h1>
                </div>
            </div>

            <p className="text-slate-600 mb-6 text-center">Upload a photo of a physical symptom and add any related text-based symptoms for a detailed visual analysis by our specialized AI.</p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="space-y-4">
                    <h2 className="text-xl font-bold text-slate-700">1. Provide Evidence</h2>
                    <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1">Upload Image</label>
                        <div className="mt-1 flex justify-center px-6 pt-5 pb-6 border-2 border-slate-400 border-dashed rounded-md">
                            <div className="space-y-1 text-center">
                                {imagePreview ? (
                                    <img src={imagePreview} alt="Symptom preview" className="mx-auto h-32 w-auto rounded-md object-contain" />
                                ) : (
                                    <UploadCloudIcon className="mx-auto h-12 w-12 text-slate-400" />
                                )}
                                <div className="flex text-sm text-slate-600 justify-center">
                                    <label htmlFor="vision-photo" className="relative cursor-pointer bg-transparent rounded-md font-medium text-cyan-600 hover:text-cyan-500 focus-within:outline-none focus-within:ring-2 focus-within:ring-offset-2 focus-within:ring-cyan-500 px-1">
                                        <span>{imagePreview ? "Change image" : "Upload an image"}</span>
                                        <input id="vision-photo" name="vision-photo" type="file" className="sr-only" onChange={handleImageChange} accept="image/*" />
                                    </label>
                                </div>
                                <p className="text-xs text-slate-500">PNG, JPG up to 10MB</p>
                            </div>
                        </div>
                    </div>
                     <div>
                        <label htmlFor="symptoms" className="block text-sm font-medium text-slate-700 mb-1">
                          Additional Symptoms / Context <span className="text-slate-500">(Optional)</span>
                        </label>
                        <textarea
                            id="symptoms"
                            value={symptomText}
                            onChange={(e) => setSymptomText(e.target.value)}
                            placeholder="e.g., Patient also reports diarrhea and abdominal pain. Rash appeared 3 days ago."
                            className={`${inputStyles} min-h-[80px]`}
                            rows={3}
                        />
                    </div>
                    <button onClick={handleAnalyze} disabled={!imageFile || isLoading} className="w-full flex justify-center py-3 px-4 border border-transparent rounded-md shadow-sm text-lg font-medium text-white bg-cyan-500 hover:bg-cyan-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-cyan-500 disabled:bg-slate-400 disabled:cursor-not-allowed transition-all">
                        {isLoading ? 'Analyzing...' : 'Analyze Evidence'}
                    </button>
                </div>

                <div className="space-y-4">
                    <h2 className="text-xl font-bold text-slate-700">2. AI Analysis</h2>
                    <div className="bg-slate-50/70 p-4 rounded-lg border border-slate-200 min-h-[300px]">
                        {isLoading && <Spinner message="Performing visual analysis..." />}
                        {error && <p className="text-red-600">{error}</p>}
                        {analysis && !isLoading && (
                            <div className="space-y-4 animate-fadeInUp">
                                <div>
                                    <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wider">Visual Observations</h3>
                                    <p className="text-slate-800 mt-1">{analysis.visual_observations}</p>
                                </div>
                                <div>
                                    <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wider">Potential Conditions</h3>
                                    <ul className="list-disc list-inside mt-2 text-slate-700 space-y-1">
                                        {analysis.potential_conditions.map((condition, index) => <li key={index}>{condition}</li>)}
                                    </ul>
                                </div>
                                <div>
                                    <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wider">Confidence & Notes</h3>
                                    <p className="text-slate-800 mt-1">{analysis.confidence_notes}</p>
                                </div>
                                <div className="bg-amber-50 p-3 rounded-lg mt-4">
                                    <p className="text-xs text-amber-900 font-semibold">{analysis.disclaimer}</p>
                                </div>
                            </div>
                        )}
                        {!analysis && !isLoading && !error && (
                            <div className="flex flex-col items-center justify-center h-full text-center text-slate-500">
                                <BotIcon className="w-12 h-12 mb-2" />
                                <p>Analysis results will appear here.</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default MedicalVisionPage;