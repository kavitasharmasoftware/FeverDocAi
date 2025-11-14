import React, { useState, useCallback } from 'react';
import { ArrowLeftIcon, BrainCircuitIcon, UploadCloudIcon, BotIcon, AlertTriangleIcon } from './icons';
import { fileToBase64 } from '../utils/image';
import { predictDiseaseFromImage, predictDiseaseFromText } from '../services/geminiService';
import Spinner from './Spinner';

interface TrainingPageProps {
  onGoBack: () => void;
}

interface ImageTrainingSample {
  image: { base64: string; mimeType: string; };
  label: string;
  previewUrl: string;
}

interface TextTrainingSample {
  inputText: string;
  label: string;
}

// Comprehensive built-in knowledge base derived from user-provided text
const diseaseData = [
  {
    name: 'Viral Fever',
    imageUrl: 'https://placehold.co/400x300/E2E8F0/475569?text=Viral+Fever',
    description: 'The most common type of fever, typically spreading through direct contact or airborne droplets. It is a symptom of infections like influenza or COVID-19. Often characterized by a sudden onset of fever, malaise, and respiratory symptoms.',
    symptoms: ['Runny nose or congestion', 'Sore throat', 'Headache', 'Fatigue or body ache', 'Chills & Sweating', 'Cough', 'Mild gastrointestinal issues', 'Body ache', 'Weakness'],
    treatment: 'Mainly supportive care. Stay hydrated, rest well, and use fever-reducing medication like acetaminophen. Antibiotics are ineffective for viral infections. Consult a doctor if symptoms worsen or persist.'
  },
  {
    name: 'Bacterial Fever',
    imageUrl: 'https://placehold.co/400x300/E2E8F0/475569?text=Bacterial+Infection',
    description: 'Caused by bacterial infections such as pneumonia, urinary tract infections (UTIs), or strep throat. Often requires targeted antibiotic treatment. Bacterial fevers can be more severe and persistent.',
    symptoms: ['High, persistent fever', 'Severe fatigue', 'Pain in a specific area (e.g., throat, chest, abdomen)', 'Swollen lymph nodes', 'Pus formation or unusual discharge', 'Chills'],
    treatment: 'Requires a course of antibiotics prescribed by a doctor. It is crucial to complete the full course even if you feel better to prevent antibiotic resistance and relapse. Hydration and rest are also important.'
  },
  {
    name: 'Dengue Fever',
    imageUrl: 'https://placehold.co/400x300/E2E8F0/475569?text=Dengue+Rash',
    description: 'Spread by the Aedes mosquito, common in tropical regions. Known as "breakbone fever" due to severe muscle and joint pain. Can progress to severe dengue with critical complications.',
    symptoms: ['Sudden high fever (up to 104°F)', 'Intense headache', 'Pain behind the eyes', 'Severe muscle and joint pain', 'Skin rashes (often appearing 2-5 days after fever onset)', 'Nausea and vomiting', 'Fatigue'],
    criticalSigns: ['Severe abdominal pain', 'Persistent vomiting', 'Rapid breathing', 'Bleeding gums or nose', 'Fatigue, restlessness or irritability', 'Blood in vomit or stool', 'Cold or clammy skin'],
    treatment: 'Supportive care is key. Stay ultra-hydrated with ORS and fluids, avoid aspirin/ibuprofen, and use acetaminophen for fever and pain. Monitor platelet count daily and seek medical attention for warning signs.'
  },
  {
    name: 'Malaria',
    imageUrl: 'https://placehold.co/400x300/E2E8F0/475569?text=Malaria+Cycle',
    description: 'Caused by Plasmodium parasites, transmitted by Anopheles mosquitoes. Unique for its cyclical fever pattern, often recurring every 2-3 days.',
    symptoms: ['Cyclical Fever: Cold stage (chills and shivering), Hot stage (high fever), Sweating stage', 'Nausea and vomiting', 'Muscle and joint pain', 'Fatigue', 'Enlarged spleen', 'Headache'],
    treatment: 'Requires antimalarial drugs like chloroquine or ACTs. Immediate diagnosis and completing the full course are crucial to prevent severe malaria and relapse. Mosquito control measures are also vital.'
  },
  {
    name: 'Typhoid Fever',
    imageUrl: 'https://placehold.co/400x300/E2E8F0/475569?text=Typhoid+Infection',
    description: 'A serious bacterial infection caused by Salmonella typhi, usually from contaminated food or water. Characterized by a gradually increasing fever.',
    symptoms: ['Prolonged fever that builds gradually (step-ladder pattern)', 'Weakness and fatigue', 'Abdominal pain', 'Loss of appetite', 'Constipation or diarrhea', 'Rose-colored spots on chest (faint rash)', 'Headache'],
    treatment: 'Treatable with antibiotics. Prevention includes drinking filtered/boiled water, avoiding raw food, and frequent hand washing. Vaccination is available and recommended in endemic areas.'
  },
  {
    name: 'Influenza (Flu)',
    imageUrl: 'https://placehold.co/400x300/E2E8F0/475569?text=Influenza+Symptoms',
    description: 'A viral infection that hits harder than the common cold, spreading through airborne droplets. Outbreaks are often seasonal. Can lead to complications like pneumonia.',
    symptoms: ['Sudden high fever (100.4°F to 104°F)', 'Severe chills and sweating', 'Dry cough', 'Muscle aches and joint pain', 'Extreme tiredness', 'Sore throat', 'Headache'],
    treatment: 'Yearly vaccination is recommended. Rest, hydration, and over-the-counter medications can ease symptoms. Antivirals may be prescribed for high-risk individuals. Good respiratory hygiene is essential.'
  },
  {
    name: 'COVID-19',
    imageUrl: 'https://placehold.co/400x300/E2E8F0/475569?text=COVID-19+Virus',
    description: 'Caused by the SARS-CoV-2 virus, this is a highly contagious respiratory illness. Fever is a common early symptom, along with a wide range of other manifestations.',
    symptoms: ['Fever or chills', 'Dry cough', 'Fatigue and body aches', 'Loss of taste or smell', 'Shortness of breath or difficulty breathing', 'Sore throat', 'Congestion or runny nose', 'Nausea or vomiting', 'Diarrhea'],
    treatment: 'Isolate immediately, get tested, and monitor oxygen levels. Rest, hydrate, and follow medical advice. Vaccination reduces severity and transmission. Seek emergency care for severe symptoms.'
  },
  {
    name: 'Rheumatic Fever',
    imageUrl: 'https://placehold.co/400x300/E2E8F0/475569?text=Rheumatic+Fever',
    description: 'A rare but serious inflammatory disease that can develop as a complication of untreated strep throat or scarlet fever. It primarily affects the heart, joints, brain, and skin.',
    symptoms: ['Fever', 'Painful and swollen joints (migratory arthralgia)', 'Chest pain or heart murmur (carditis)', 'Fatigue and shortness of breath', 'Involuntary muscle movements (chorea)', 'Skin rash (erythema marginatum)', 'Small, painless lumps under the skin (nodules)'],
    treatment: 'Requires antibiotics to eliminate residual strep bacteria and anti-inflammatory medications. Long-term management (prophylactic antibiotics) is often needed to prevent recurrence and heart damage. Rest is important.'
  },
  {
    name: 'Heatstroke',
    imageUrl: 'https://placehold.co/400x300/E2E8F0/475569?text=Heatstroke+Warning',
    description: 'A medical emergency where the body overheats due to prolonged exposure to high temperatures or strenuous physical activity in heat, and cannot regulate its temperature.',
    symptoms: ['High body temperature (104°F/40°C+)', 'Hot, red, or flushed skin (may or may not be sweating)', 'Confusion or disorientation', 'Rapid heartbeat', 'Dizziness or fainting', 'Nausea and vomiting', 'Throbbing headache', 'Seizures'],
    treatment: 'Immediate emergency medical care is required. Move to a cooler area, remove excess clothing, use cold compresses or ice packs on neck, armpits, and groin, and offer water if conscious and able to drink. Do NOT give fever-reducing medication.'
  },
  {
    name: 'Yellow Fever',
    imageUrl: 'https://placehold.co/400x300/E2E8F0/475569?text=Yellow+Fever+Jaundice',
    description: 'A viral hemorrhagic disease spread by mosquitoes in tropical and subtropical areas of Africa and South America. Named for the jaundice that can occur in severe cases.',
    symptoms: ['Acute phase: Fever, chills, muscle pain, headache, backache, loss of appetite, nausea, vomiting. Toxic phase (15% of cases): Jaundice, abdominal pain, bleeding (eyes, nose, mouth), kidney failure, liver damage, shock.'],
    treatment: 'No specific antiviral treatment. Treatment is supportive. Vaccination offers lifelong protection and is highly recommended for travel to or residence in endemic areas. Mosquito bite prevention is crucial.'
  },
  {
    name: 'Scarlet Fever',
    imageUrl: 'https://placehold.co/400x300/E2E8F0/475569?text=Scarlet+Fever+Rash',
    description: 'Triggered by the same bacteria as strep throat (Group A Streptococcus), mainly affecting children. Known for its distinct red, sandpaper-like rash and "strawberry tongue."',
    symptoms: ['Sudden high fever', 'Red, sandpaper-like rash (usually starting on neck and chest, spreading to trunk and limbs)', 'Flushed face with pale area around mouth (circumoral pallor)', '"Strawberry tongue" (red and bumpy, sometimes white coating)', 'Sore throat with white patches or streaks of pus', 'Headache', 'Nausea, vomiting, abdominal pain'],
    treatment: 'A 10-day course of antibiotics (like penicillin) is required to prevent complications like rheumatic fever. Rest, fluids, and pain relief also help. Good hand hygiene prevents spread.'
  },
  {
    name: 'H1N1 (Swine Flu)',
    imageUrl: 'https://placehold.co/400x300/E2E8F0/475569?text=H1N1+Flu',
    description: 'A subtype of the influenza virus that is now part of seasonal flu strains. Symptoms are similar to regular flu but can be more intense, especially in vulnerable populations.',
    symptoms: ['Fever over 100°F (37.8°C)', 'Chills and body aches', 'Cough and sore throat', 'Nasal congestion or runny nose', 'Fatigue', 'Vomiting and diarrhea (more common in children)'],
    treatment: 'Annual flu shot includes H1N1 protection. Antiviral medication (e.g., oseltamivir) can be prescribed, especially within 48 hours of symptom onset. Good hygiene, rest, and hydration are key.'
  },
  {
    name: 'Chikungunya',
    imageUrl: 'https://placehold.co/400x300/E2E8F0/475569?text=Chikungunya+Joints',
    description: 'A viral disease transmitted to humans by infected mosquitoes. Characterized by sudden onset of fever and severe joint pain, often debilitating.',
    symptoms: ['Sudden high fever', 'Severe joint pain (often in hands and feet, can be long-lasting)', 'Headache', 'Muscle pain', 'Joint swelling', 'Rash', 'Nausea', 'Fatigue'],
    treatment: 'No specific antiviral treatment. Treatment is supportive, focusing on relieving symptoms. Rest, fluids, and pain relievers (acetaminophen) are recommended. Avoid aspirin/NSAIDs until dengue is ruled out.'
  }
];

// Initial set of image training samples with placeholder images
// In a real self-training scenario, these would be autonomously fetched.
const initialImageTrainingSet: ImageTrainingSample[] = [
  {
    image: { base64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", mimeType: "image/png" },
    label: "Measles Rash",
    previewUrl: "https://placehold.co/100x100/fecaca/dc2626?text=Measles+Rash", // Using placeholder URL for visual
  },
  {
    image: { base64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", mimeType: "image/png" },
    label: "Red Eye Conjunctivitis",
    previewUrl: "https://placehold.co/100x100/ffdede/b91c1c?text=Red+Eye",
  },
  {
    image: { base64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASgAAO8pAAAAABJRU5ErkJggg==", mimeType: "image/png" },
    label: "Swollen Tongue (Strawberry Tongue)",
    previewUrl: "https://placehold.co/100x100/ffcfd0/9f1239?text=Strawberry+Tongue",
  },
  {
    image: { base64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASgAAO8pAAAAABJRU5ErkJggg==", mimeType: "image/png" },
    label: "Pale Palm (Anemia)",
    previewUrl: "https://placehold.co/100x100/e5e7eb/4b5563?text=Pale+Palm",
  },
  {
    image: { base64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASgAAO8pAAAAABJRU5ErkJggg==", mimeType: "image/png" },
    label: "Discolored Nails (Yellow Nail Syndrome)",
    previewUrl: "https://placehold.co/100x100/fef08a/a16207?text=Yellow+Nails",
  },
  {
    image: { base64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASgAAO8pAAAAABJRU5ErkJggg==", mimeType: "image/png" },
    label: "Dengue Rash",
    previewUrl: "https://placehold.co/100x100/fed7aa/ea580c?text=Dengue+Rash",
  },
  {
    image: { base64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASgAAO8pAAAAABJRU5ErkJggg==", mimeType: "image/png" },
    label: "Chickenpox Lesions",
    previewUrl: "https://placehold.co/100x100/fecdd3/f43f5e?text=Chickenpox",
  },
  {
    image: { base64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASgAAO8pAAAAABJRU5ErkJggg==", mimeType: "image/png" },
    label: "Flushed Face",
    previewUrl: "https://placehold.co/100x100/fee2e2/ef4444?text=Flushed+Face",
  },
];


const initialTextTrainingSet: TextTrainingSample[] = [
  // --- Self-Training Fever Diagnostic AI Behavioral Blueprint (Updated as per user's final prompt) ---
  {
    inputText: `You are a Fever Diagnostic AI with Self-Training Capability.

    Begin self-searching open medical datasets, research repositories, and public healthcare image archives to collect high-quality labeled examples of:

    Fever-related symptoms (e.g. chickenpox rash, red eyes, inflamed tongue, pale palms, discolored nails)

    Body part images (face, eyes, tongue, palm, nail, rash)

    Cough sound clips associated with infection

    Symptom report templates and disease summaries

    Behavior:

    Auto-fetch & curate images with descriptive labels (e.g. “measles rash,” “red tongue”) and add to Supervised Learning image set.

    When no label is available, infer from filename, tags, or medical context.

    Tag each image with a symptom label and disease label, and trigger internal training.

    Add sound clips to cough analysis pipeline, and verbal/text data to symptom parser.

    Training Objective:

    Learn to detect fever-linked symptoms from images

    Generate diagnostic predictions using vision + simulated thermal + audio + text

    Suggest probable diseases and triage severity

    Output:

    Fill image training set with relevant visuals

    Train visual classifiers (e.g. "Identify rash", "Detect red tongue", "Spot eye redness")

    Improve inference accuracy over time via dataset expansion`,
    label: "Self-Fetch Training Data for Fever AI Blueprint"
  },
  // --- Existing symptom examples ---
  { inputText: "Sudden high fever up to 104°F, intense headache, pain behind the eyes, severe muscle and joint pain, and skin rashes.", label: "Dengue Fever" },
  { inputText: "Cyclical pattern of chills and shivering, followed by high fever, and then profuse sweating.", label: "Malaria" },
  { inputText: "Prolonged fever that builds up gradually, weakness, abdominal pain, and rose-colored spots on the chest.", label: "Typhoid Fever" },
  { inputText: "Sudden high fever, a red rash that feels like sandpaper, a flushed face, and a red, bumpy 'strawberry' tongue.", label: "Scarlet Fever" },
  { inputText: "Extremely high body temperature, hot and dry skin without sweating, confusion, and a rapid heartbeat.", label: "Heatstroke" },
  { inputText: "Sudden high fever, severe chills, dry cough, muscle aches, and extreme tiredness.", label: "Influenza (Flu)" },
  { inputText: "Fever, dry cough, fatigue, and a loss of taste or smell.", label: "COVID-19" },
  { inputText: "Fever with painful and swollen joints and chest pain, appearing 2-4 weeks after a strep infection.", label: "Rheumatic Fever" },
  { inputText: "Fever, chills, headache, followed by jaundice (yellowing skin/eyes) and abdominal pain.", label: "Yellow Fever" },
  { inputText: "Fever over 100°F, chills, body aches, cough, and sore throat.", label: "H1N1 (Swine Flu)" },
  { inputText: "Sudden fever with runny nose, sore throat, headache, and body ache.", label: "Viral Fever" },
  { inputText: "High, persistent fever with severe fatigue and pain in a specific area, not resolving on its own.", label: "Bacterial Fever" },
  { inputText: "Sudden high fever and severe joint pain, especially in hands and feet, with a rash.", label: "Chikungunya" },
];

const KnowledgeBase = () => (
    <div className="space-y-6 animate-fadeInUp">
      {diseaseData.map(disease => (
        <div key={disease.name} className="p-6 bg-slate-50/70 rounded-lg border border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="md:col-span-1">
            <img src={disease.imageUrl} alt={disease.name} className="rounded-lg shadow-md w-full h-auto object-cover" />
          </div>
          <div className="md:col-span-2">
            <h3 className="text-2xl font-bold text-slate-800">{disease.name}</h3>
            <p className="text-slate-600 mt-1 mb-4">{disease.description}</p>
            
            <h4 className="text-sm font-semibold text-slate-700 uppercase tracking-wider">Common Symptoms</h4>
            <ul className="list-disc list-inside mt-2 text-slate-700 space-y-1">
              {disease.symptoms.map(symptom => <li key={symptom}>{symptom}</li>)}
            </ul>
            
            {disease.criticalSigns && (
              <div className="mt-4 p-3 bg-red-50 border-l-4 border-red-400">
                <h5 className="font-bold text-red-800 flex items-center gap-2"><AlertTriangleIcon className="w-5 h-5" /> Critical Warning Signs</h5>
                <ul className="list-disc list-inside mt-2 text-red-700 text-sm space-y-1">
                  {disease.criticalSigns.map(sign => <li key={sign}>{sign}</li>)}
                </ul>
              </div>
            )}

            <h4 className="text-sm font-semibold text-slate-700 uppercase tracking-wider mt-4">Treatment & Care</h4>
            <p className="mt-2 text-slate-700">{disease.treatment}</p>
          </div>
        </div>
      ))}
    </div>
);


const InteractiveTrainer = () => {
  const [trainingMode, setTrainingMode] = useState<'image' | 'text'>('image');
  // Initialize imageTrainingSet with predefined samples
  const [imageTrainingSet, setImageTrainingSet] = useState<ImageTrainingSample[]>(initialImageTrainingSet);
  const [imageForTraining, setImageForTraining] = useState<{ file: File; previewUrl: string } | null>(null);
  const [currentImageLabel, setCurrentImageLabel] = useState('');
  const [imageForPrediction, setImageForPrediction] = useState<{ file: File; previewUrl: string } | null>(null);
  const [imagePredictionResult, setImagePredictionResult] = useState<string | null>(null);
  const [textTrainingSet, setTextTrainingSet] = useState<TextTrainingSample[]>(initialTextTrainingSet);
  const [textForTraining, setTextForTraining] = useState('');
  const [currentTextLabel, setCurrentTextLabel] = useState('');
  const [textForPrediction, setTextForPrediction] = useState('');
  const [textPredictionResult, setTextPredictionResult] = useState<string | null>(null);
  const [isPredicting, setIsPredicting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const inputStyles = "w-full px-3 py-2 bg-slate-50 text-slate-800 border border-slate-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-amber-500 placeholder-slate-400 transition-all duration-200";
  const textAreaStyles = `${inputStyles} min-h-[80px]`;
  
    const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>, type: 'training' | 'prediction') => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      const previewUrl = URL.createObjectURL(file);
      if (type === 'training') {
        setImageForTraining({ file, previewUrl });
      } else {
        setImageForPrediction({ file, previewUrl });
        setImagePredictionResult(null);
      }
    }
  };

  const handleAddToImageTrainingSet = useCallback(async () => {
    if (!imageForTraining || !currentImageLabel.trim()) return;
    const { file } = imageForTraining;
    const base64 = await fileToBase64(file);
    const newSample: ImageTrainingSample = {
      image: { base64, mimeType: file.type },
      label: currentImageLabel.trim(),
      previewUrl: imageForTraining.previewUrl,
    };
    setImageTrainingSet(prev => [...prev, newSample]);
    setImageForTraining(null);
    setCurrentImageLabel('');
  }, [imageForTraining, currentImageLabel]);

  const handleImagePredict = useCallback(async () => {
    if (!imageForPrediction || imageTrainingSet.length === 0) {
      setError("Please add at least one image to the training set before predicting.");
      return;
    }
    setIsPredicting(true);
    setError(null);
    setImagePredictionResult(null);
    try {
      const { file } = imageForPrediction;
      const base64 = await fileToBase64(file);
      const imageToPredict = { base64, mimeType: file.type };
      const result = await predictDiseaseFromImage(imageToPredict, imageTrainingSet.map(s => ({image: s.image, label: s.label})));
      setImagePredictionResult(result);
    } catch (err) {
      console.error("Prediction failed:", err);
      setError("An error occurred during prediction. Please check the console.");
    } finally {
      setIsPredicting(false);
    }
  }, [imageForPrediction, imageTrainingSet]);

  const handleAddToTextTrainingSet = useCallback(() => {
    if (!textForTraining.trim() || !currentTextLabel.trim()) return;
    const newSample: TextTrainingSample = {
      inputText: textForTraining.trim(),
      label: currentTextLabel.trim(),
    };
    setTextTrainingSet(prev => [...prev, newSample]);
    setTextForTraining('');
    setCurrentTextLabel('');
  }, [textForTraining, currentTextLabel]);

  const handleTextPredict = useCallback(async () => {
    if (!textForPrediction.trim() || textTrainingSet.length === 0) {
      setError("Please add at least one text sample to the training set before predicting.");
      return;
    }
    setIsPredicting(true);
    setError(null);
    setTextPredictionResult(null);
    try {
      const result = await predictDiseaseFromText(textForPrediction.trim(), textTrainingSet);
      setTextPredictionResult(result);
    } catch (err) {
      console.error("Text prediction failed:", err);
      setError("An error occurred during text prediction. Please check the console.");
    } finally {
      setIsPredicting(false);
    }
  }, [textForPrediction, textTrainingSet]);
  
    const subTabStyle = (isActive: boolean) =>
    `px-4 py-2 text-sm font-semibold rounded-t-lg transition-colors focus:outline-none ${
      isActive
        ? 'bg-slate-100/80 border-b-2 border-amber-500 text-amber-600'
        : 'text-slate-500 hover:bg-slate-100/50'
    }`;


  return (
    <div className="animate-fadeInUp">
        <div className="flex border-b border-slate-300 mb-6">
            <button onClick={() => setTrainingMode('image')} className={subTabStyle(trainingMode === 'image')}>Image Training</button>
            <button onClick={() => setTrainingMode('text')} className={subTabStyle(trainingMode === 'text')}>Text Training</button>
        </div>
        
        {trainingMode === 'image' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 animate-fadeInUp">
          <div className="space-y-6 p-6 bg-slate-50/70 rounded-lg border border-slate-200">
            <h2 className="text-2xl font-bold text-slate-800">1. Supervised Learning</h2>
            <div className="space-y-2">
              <label className="block text-sm font-medium text-slate-700">Upload Training Image</label>
              <div className="mt-1 flex justify-center px-6 pt-5 pb-6 border-2 border-slate-300 border-dashed rounded-md">
                <div className="space-y-1 text-center">
                  {imageForTraining ? ( <img src={imageForTraining.previewUrl} alt="Training preview" className="mx-auto h-24 w-auto rounded-md object-contain" /> ) : ( <UploadCloudIcon className="mx-auto h-12 w-12 text-slate-400" /> )}
                  <div className="flex text-sm text-slate-600 justify-center">
                    <label htmlFor="training-photo" className="relative cursor-pointer bg-transparent rounded-md font-medium text-amber-600 hover:text-amber-500 px-1">
                      <span>Select an image</span>
                      <input id="training-photo" name="training-photo" type="file" className="sr-only" onChange={(e) => handleImageFileChange(e, 'training')} accept="image/*" />
                    </label>
                  </div>
                </div>
              </div>
            </div>
            <div className="space-y-2">
              <label htmlFor="label" className="block text-sm font-medium text-slate-700">Disease Label</label>
              <input type="text" name="label" id="label" value={currentImageLabel} onChange={(e) => setCurrentImageLabel(e.target.value)} placeholder="e.g., Chickenpox, Measles Rash" className={inputStyles} />
            </div>
            <button onClick={handleAddToImageTrainingSet} disabled={!imageForTraining || !currentImageLabel.trim()} className="w-full py-2 px-4 border border-transparent rounded-md shadow-sm text-base font-medium text-white bg-amber-500 hover:bg-amber-600 disabled:bg-slate-400 transition-colors">Add to Image Set</button>
          </div>
          <div className="space-y-6 p-6 bg-slate-50/70 rounded-lg border border-slate-200">
            <h2 className="text-2xl font-bold text-slate-800">2. Inference</h2>
            <div className="space-y-2">
              <label className="block text-sm font-medium text-slate-700">Upload Image for Prediction</label>
              <div className="mt-1 flex justify-center px-6 pt-5 pb-6 border-2 border-slate-300 border-dashed rounded-md">
                <div className="space-y-1 text-center">
                  {imageForPrediction ? ( <img src={imageForPrediction.previewUrl} alt="Prediction preview" className="mx-auto h-24 w-auto rounded-md object-contain" /> ) : ( <UploadCloudIcon className="mx-auto h-12 w-12 text-slate-400" /> )}
                  <div className="flex text-sm text-slate-600 justify-center">
                    <label htmlFor="prediction-photo" className="relative cursor-pointer bg-transparent rounded-md font-medium text-teal-600 hover:text-teal-500 px-1">
                      <span>Select an image</span>
                      <input id="prediction-photo" name="prediction-photo" type="file" className="sr-only" onChange={(e) => handleImageFileChange(e, 'prediction')} accept="image/*" />
                    </label>
                  </div>
                </div>
              </div>
            </div>
            <button onClick={handleImagePredict} disabled={!imageForPrediction || imageTrainingSet.length === 0 || isPredicting} className="w-full py-2 px-4 border border-transparent rounded-md shadow-sm text-base font-medium text-white bg-teal-500 hover:bg-teal-600 disabled:bg-slate-400 transition-colors">{isPredicting ? 'Predicting...' : 'Predict from Image'}</button>
            {isPredicting && <Spinner message="Analyzing image with training data..." />}
            {imagePredictionResult && !isPredicting && (
              <div className="p-4 bg-teal-50 border border-teal-200 rounded-lg animate-fadeInUp">
                <h3 className="text-lg font-semibold text-teal-800 flex items-center gap-2"><BotIcon className="w-6 h-6"/> Prediction Result</h3>
                <p className="text-2xl font-bold text-teal-700 mt-2">{imagePredictionResult}</p>
              </div>
            )}
            {error && <p className="text-sm text-red-600 mt-2">{error}</p>}
          </div>
           <div className="md:col-span-2 mt-8 pt-6 border-t border-slate-300">
                <h3 className="text-xl font-bold text-slate-700 mb-4">Current Image Training Set ({imageTrainingSet.length} items)</h3>
                {imageTrainingSet.length === 0 ? (
                    <p className="text-center text-slate-500 p-4 bg-slate-50 rounded-lg">Your image training set is empty.</p>
                ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
                    {imageTrainingSet.map((sample, index) => (
                        <div key={index} className="relative group bg-slate-100 rounded-lg shadow-sm overflow-hidden">
                        <img src={sample.previewUrl} alt={sample.label} className="w-full h-32 object-cover"/>
                        <div className="absolute bottom-0 left-0 right-0 bg-black/60 p-2">
                            <p className="text-white text-xs font-semibold truncate">{sample.label}</p>
                        </div>
                        </div>
                    ))}
                    </div>
                )}
            </div>
        </div>
      )}

      {trainingMode === 'text' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 animate-fadeInUp">
            <div className="space-y-6 p-6 bg-slate-50/70 rounded-lg border border-slate-200">
                <h2 className="text-2xl font-bold text-slate-800">1. Supervised Learning</h2>
                <div className="space-y-2">
                    <label htmlFor="text-input" className="block text-sm font-medium text-slate-700">Symptom Description / Input</label>
                    <textarea id="text-input" value={textForTraining} onChange={(e) => setTextForTraining(e.target.value)} placeholder="e.g., High fever, chills, and a painful rash with small blisters..." className={textAreaStyles} />
                </div>
                <div className="space-y-2">
                    <label htmlFor="text-label" className="block text-sm font-medium text-slate-700">Disease Label / Output</label>
                    <input type="text" id="text-label" value={currentTextLabel} onChange={(e) => setCurrentTextLabel(e.target.value)} placeholder="e.g., Chickenpox" className={inputStyles} />
                </div>
                <button onClick={handleAddToTextTrainingSet} disabled={!textForTraining.trim() || !currentTextLabel.trim()} className="w-full py-2 px-4 border border-transparent rounded-md shadow-sm text-base font-medium text-white bg-amber-500 hover:bg-amber-600 disabled:bg-slate-400 transition-colors">Add to Text Set</button>
            </div>

            <div className="space-y-6 p-6 bg-slate-50/70 rounded-lg border border-slate-200">
                <h2 className="text-2xl font-bold text-slate-800">2. Inference</h2>
                <div className="space-y-2">
                    <label htmlFor="text-predict" className="block text-sm font-medium text-slate-700">Symptom Description to Predict</label>
                    <textarea id="text-predict" value={textForPrediction} onChange={(e) => setTextForPrediction(e.target.value)} placeholder="Enter new symptoms here..." className={textAreaStyles} />
                </div>
                <button onClick={handleTextPredict} disabled={!textForPrediction.trim() || textTrainingSet.length === 0 || isPredicting} className="w-full py-2 px-4 border border-transparent rounded-md shadow-sm text-base font-medium text-white bg-teal-500 hover:bg-teal-600 disabled:bg-slate-400 transition-colors">{isPredicting ? 'Predicting...' : 'Predict from Text'}</button>
                {isPredicting && <Spinner message="Analyzing text with training data..." />}
                {textPredictionResult && !isPredicting && (
                    <div className="p-4 bg-teal-50 border border-teal-200 rounded-lg animate-fadeInUp">
                        <h3 className="text-lg font-semibold text-teal-800 flex items-center gap-2"><BotIcon className="w-6 h-6"/> Prediction Result</h3>
                        <p className="text-2xl font-bold text-teal-700 mt-2">{textPredictionResult}</p>
                    </div>
                )}
                {error && <p className="text-sm text-red-600 mt-2">{error}</p>}
            </div>
            <div className="md:col-span-2 mt-8 pt-6 border-t border-slate-300">
                <h3 className="text-xl font-bold text-slate-700 mb-4">Current Text Training Set ({textTrainingSet.length} items)</h3>
                {textTrainingSet.length === 0 ? (
                    <p className="text-center text-slate-500 p-4 bg-slate-50 rounded-lg">Your text training set is empty.</p>
                ) : (
                    <div className="space-y-2 max-h-48 overflow-y-auto custom-scrollbar">
                    {textTrainingSet.map((sample, index) => (
                        <div key={index} className="bg-slate-100 p-3 rounded-lg border border-slate-200">
                            <p className="text-xs text-slate-500 font-semibold">INPUT</p>
                            <p className="text-sm text-slate-800 mb-1">{sample.inputText}</p>
                            <p className="text-xs text-amber-600 font-semibold">LABEL</p>
                            <p className="text-sm font-medium text-amber-800">{sample.label}</p>
                        </div>
                    ))}
                    </div>
                )}
            </div>
        </div>
      )}
    </div>
  )
};


const TrainingPage: React.FC<TrainingPageProps> = ({ onGoBack }) => {
  const [activeTab, setActiveTab] = useState<'knowledge' | 'interactive'>('knowledge');

  const tabStyle = (isActive: boolean) =>
    `px-6 py-3 text-base font-semibold rounded-t-lg transition-colors focus:outline-none -mb-px border-b-2 ${
      isActive
        ? 'border-amber-500 text-amber-600'
        : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
    }`;

  return (
    <div className="w-full max-w-7xl mx-auto bg-white/60 backdrop-blur-sm p-6 sm:p-8 rounded-2xl shadow-lg border border-slate-200 animate-fadeInUp">
      <div className="flex items-center justify-between mb-6">
        <button onClick={onGoBack} className="flex items-center text-slate-600 hover:text-slate-800 transition-colors">
          <ArrowLeftIcon className="w-5 h-5 mr-2" />
          <span className="font-medium">Back to Home</span>
        </button>
        <div className="flex items-center">
          <BrainCircuitIcon className="w-8 h-8 text-amber-500" />
          <h1 className="text-3xl font-bold text-slate-800 ml-3">AI Training Hub</h1>
        </div>
      </div>

      <div className="flex border-b border-slate-300 mb-6">
        <button onClick={() => setActiveTab('knowledge')} className={tabStyle(activeTab === 'knowledge')}>Built-in Knowledge Base</button>
        <button onClick={() => setActiveTab('interactive')} className={tabStyle(activeTab === 'interactive')}>Interactive Training</button>
      </div>

      {activeTab === 'knowledge' && <KnowledgeBase />}
      {activeTab === 'interactive' && <InteractiveTrainer />}
    </div>
  );
};

export default TrainingPage;
