'use client';

import { useWorkflowStore } from '@/store/workflowStore';
import { useTranslation } from '@/lib/i18n';
import { motion } from 'framer-motion';
import { Check } from 'lucide-react';

const steps = [
    { step: 1 as const, titleKey: 'step1Title', descKey: 'step1Desc' },
    { step: 2 as const, titleKey: 'step2Title', descKey: 'step2Desc' },
    { step: 3 as const, titleKey: 'step3Title', descKey: 'step3Desc' },
    { step: 4 as const, titleKey: 'step4Title', descKey: 'step4Desc' },
];

export function Stepper() {
    const { language, currentStep, setCurrentStep, generatedSchema } = useWorkflowStore();
    const t = useTranslation(language);

    const canNavigateTo = (step: 1 | 2 | 3 | 4) => {
        if (step === 1) return true;
        if (step === 2) return !!generatedSchema;
        if (step === 3) return !!generatedSchema;
        if (step === 4) return true;
        return false;
    };

    return (
        <div className="w-full max-w-4xl mx-auto py-8">
            <div className="liquid-glass rounded-2xl px-8 py-6">
                <div className="relative flex items-center justify-between">
                    {/* Connecting Line Background */}
                    <div className="absolute top-5 left-0 right-0 h-px bg-white/10 rounded-full -z-10" />

                    {steps.map((item, index) => {
                        const isActive = currentStep === item.step;
                        const isCompleted = currentStep > item.step;

                        return (
                            <div key={item.step} className="relative flex-1 flex flex-col items-center">
                                {index < steps.length - 1 && (
                                    <div className="absolute top-5 left-1/2 w-full h-px -z-10">
                                        <div
                                            className={`h-full transition-all duration-500 ease-in-out ${isCompleted ? 'bg-white/50' : 'bg-transparent'}`}
                                        />
                                    </div>
                                )}

                                <button
                                    onClick={() => canNavigateTo(item.step as 1|2|3|4) && setCurrentStep(item.step as 1|2|3|4)}
                                    disabled={!canNavigateTo(item.step as 1|2|3|4)}
                                    className={`group relative flex flex-col items-center ${canNavigateTo(item.step as 1|2|3|4) ? 'cursor-pointer' : 'cursor-not-allowed'}`}
                                >
                                    <motion.div
                                        className={`w-10 h-10 rounded-full flex items-center justify-center transition-all duration-300 relative z-10 ${
                                            isActive
                                                ? 'liquid-glass text-white shadow-[0_0_20px_rgba(255,255,255,0.15)]'
                                                : isCompleted
                                                    ? 'bg-white/20 text-white'
                                                    : 'bg-white/5 text-white/30 group-hover:bg-white/10'
                                        }`}
                                        whileHover={canNavigateTo(item.step as 1|2|3|4) ? { scale: 1.1 } : {}}
                                        whileTap={canNavigateTo(item.step as 1|2|3|4) ? { scale: 0.9 } : {}}
                                    >
                                        {isCompleted ? (
                                            <Check className="w-5 h-5" />
                                        ) : (
                                            <span className="font-bold text-sm">{item.step}</span>
                                        )}
                                    </motion.div>

                                    <div className="mt-4 text-center">
                                        <p className={`font-medium text-sm transition-colors ${isActive ? 'text-white' : isCompleted ? 'text-white/60' : 'text-white/30'}`}>
                                            {t(item.titleKey as any)}
                                        </p>
                                        <p className="text-[10px] text-white/25 mt-1 uppercase tracking-wider font-light">
                                            {t(item.descKey as any)}
                                        </p>
                                    </div>
                                </button>
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
