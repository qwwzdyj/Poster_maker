'use client';

import { Settings, RotateCcw, Globe } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useWorkflowStore } from '@/store/workflowStore';
import { useTranslation } from '@/lib/i18n';
import { motion } from 'framer-motion';

interface HeaderProps {
    onOpenSettings: () => void;
}

export function Header({ onOpenSettings }: HeaderProps) {
    const { language, setLanguage, resetProject } = useWorkflowStore();
    const t = useTranslation(language);

    return (
        <motion.header
            initial={{ y: -20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            className="sticky top-0 z-40 px-6 py-4"
        >
            <div className="liquid-glass rounded-full max-w-7xl mx-auto px-6 py-3 flex items-center justify-between">
                {/* Logo */}
                <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full liquid-glass flex items-center justify-center">
                        <span className="text-white font-bold text-sm">AI</span>
                    </div>
                    <h1
                        className="text-lg font-semibold text-white tracking-tight"
                        style={{ fontFamily: "'Instrument Serif', serif" }}
                    >
                        {t('appTitle')}
                    </h1>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2">
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setLanguage(language === 'en' ? 'zh' : 'en')}
                        className="text-white/60 hover:text-white hover:bg-white/5 rounded-full"
                    >
                        <Globe className="w-4 h-4 mr-1.5" />
                        {language === 'en' ? 'EN' : '中文'}
                    </Button>

                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={resetProject}
                        className="text-white/60 hover:text-white hover:bg-white/5 rounded-full"
                    >
                        <RotateCcw className="w-4 h-4 mr-1.5" />
                        {t('resetProject')}
                    </Button>

                    <button
                        onClick={onOpenSettings}
                        className="liquid-glass rounded-full px-4 py-2 text-white/80 hover:text-white text-sm font-medium flex items-center gap-1.5 hover:bg-white/5 transition-colors"
                    >
                        <Settings className="w-4 h-4" />
                        {t('settings')}
                    </button>
                </div>
            </div>
        </motion.header>
    );
}
