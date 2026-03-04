import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Save, User, Building, Phone, MapPin, Hash, Globe, FileText, Info } from 'lucide-react';
import { Settings, OperatorProfile } from '../types';
import { storage } from '../services/storage';

interface ProfileModalProps {
    isOpen: boolean;
    onClose: () => void;
    settings: Settings;
    onSave: (settings: Settings) => void;
}

export default function ProfileModal({ isOpen, onClose, settings, onSave }: ProfileModalProps) {
    const [profile, setProfile] = useState<OperatorProfile>(settings.operatorProfile || {});

    if (!isOpen) return null;

    const handleSave = () => {
        const updatedSettings = { ...settings, operatorProfile: profile };
        storage.saveSettings(updatedSettings);
        onSave(updatedSettings);
        onClose();
    };

    const handleChange = (field: keyof OperatorProfile, value: string) => {
        setProfile(prev => ({ ...prev, [field]: value }));
    };

    return (
        <AnimatePresence>
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onClick={onClose}
                    className="absolute inset-0 bg-ink/40 backdrop-blur-sm"
                />

                <motion.div
                    initial={{ opacity: 0, scale: 0.95, y: 20 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: 20 }}
                    onClick={(e) => e.stopPropagation()}
                    className="relative w-full max-w-2xl bg-white rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden"
                >
                    {/* Header */}
                    <div className="flex items-center justify-between p-6 border-b border-line/50 shrink-0">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                                <User className="w-5 h-5" />
                            </div>
                            <div>
                                <h2 className="text-xl font-semibold">Operator Profile</h2>
                                <p className="text-sm opacity-60">Context the AI can access when working for you</p>
                            </div>
                        </div>
                        <button
                            onClick={onClose}
                            className="p-2 hover:bg-black/5 rounded-full transition-colors"
                        >
                            <X className="w-5 h-5 opacity-60" />
                        </button>
                    </div>

                    {/* Content */}
                    <div className="flex-1 overflow-y-auto no-scrollbar p-6 space-y-6 bg-surface">

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <div className="space-y-4">
                                <h3 className="text-sm font-semibold uppercase tracking-wider opacity-60">Personal Info</h3>

                                <div className="space-y-1.5">
                                    <label className="text-sm font-medium opacity-80 flex items-center gap-2">
                                        <User className="w-4 h-4" /> Name
                                    </label>
                                    <input
                                        type="text"
                                        value={profile.name || ''}
                                        onChange={(e) => handleChange('name', e.target.value)}
                                        className="w-full bg-white border border-line focus:border-emerald-500 rounded-xl px-4 py-2.5 outline-none transition-all placeholder:opacity-30 text-sm"
                                        placeholder="E.g. Alex Johnson"
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-sm font-medium opacity-80 flex items-center gap-2">
                                        <Phone className="w-4 h-4" /> Phone Number
                                    </label>
                                    <input
                                        type="text"
                                        value={profile.phone || ''}
                                        onChange={(e) => handleChange('phone', e.target.value)}
                                        className="w-full bg-white border border-line focus:border-emerald-500 rounded-xl px-4 py-2.5 outline-none transition-all placeholder:opacity-30 text-sm"
                                        placeholder="E.g. +1 555-0198"
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-sm font-medium opacity-80 flex items-center gap-2">
                                        <Globe className="w-4 h-4" /> Social Media / Links
                                    </label>
                                    <input
                                        type="text"
                                        value={profile.socialMedia || ''}
                                        onChange={(e) => handleChange('socialMedia', e.target.value)}
                                        className="w-full bg-white border border-line focus:border-emerald-500 rounded-xl px-4 py-2.5 outline-none transition-all placeholder:opacity-30 text-sm"
                                        placeholder="E.g. x.com/alex, github.com/alexj"
                                    />
                                </div>
                            </div>

                            <div className="space-y-4">
                                <h3 className="text-sm font-semibold uppercase tracking-wider opacity-60">Company / Business</h3>

                                <div className="space-y-1.5">
                                    <label className="text-sm font-medium opacity-80 flex items-center gap-2">
                                        <Building className="w-4 h-4" /> Company Name
                                    </label>
                                    <input
                                        type="text"
                                        value={profile.companyName || ''}
                                        onChange={(e) => handleChange('companyName', e.target.value)}
                                        className="w-full bg-white border border-line focus:border-emerald-500 rounded-xl px-4 py-2.5 outline-none transition-all placeholder:opacity-30 text-sm"
                                        placeholder="E.g. Acme Corp"
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-sm font-medium opacity-80 flex items-center gap-2">
                                        <Hash className="w-4 h-4" /> Registration / Tax No.
                                    </label>
                                    <input
                                        type="text"
                                        value={profile.registrationNumber || ''}
                                        onChange={(e) => handleChange('registrationNumber', e.target.value)}
                                        className="w-full bg-white border border-line focus:border-emerald-500 rounded-xl px-4 py-2.5 outline-none transition-all placeholder:opacity-30 text-sm"
                                        placeholder="E.g. KVK: 12345678"
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <label className="text-sm font-medium opacity-80 flex items-center gap-2">
                                        <MapPin className="w-4 h-4" /> Address
                                    </label>
                                    <input
                                        type="text"
                                        value={profile.address || ''}
                                        onChange={(e) => handleChange('address', e.target.value)}
                                        className="w-full bg-white border border-line focus:border-emerald-500 rounded-xl px-4 py-2.5 outline-none transition-all placeholder:opacity-30 text-sm"
                                        placeholder="E.g. 123 Tech Avenue, NY 10001"
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="space-y-4 pt-4 border-t border-line/50">
                            <h3 className="text-sm font-semibold uppercase tracking-wider opacity-60">Context for AI</h3>

                            <div className="space-y-1.5">
                                <label className="text-sm font-medium opacity-80 flex items-center gap-2">
                                    <FileText className="w-4 h-4" /> About You / Company
                                </label>
                                <textarea
                                    value={profile.about || ''}
                                    onChange={(e) => handleChange('about', e.target.value)}
                                    className="w-full bg-white border border-line focus:border-emerald-500 rounded-xl px-4 py-3 outline-none transition-all placeholder:opacity-30 text-sm resize-none h-24"
                                    placeholder="Describe your role, company mission, target audience, or primary focus. The AI will use this context when analyzing business and generating content."
                                />
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-sm font-medium opacity-80 flex items-center gap-2">
                                    <Info className="w-4 h-4" /> Additional Details (Preferences)
                                </label>
                                <textarea
                                    value={profile.additionalInfo || ''}
                                    onChange={(e) => handleChange('additionalInfo', e.target.value)}
                                    className="w-full bg-white border border-line focus:border-emerald-500 rounded-xl px-4 py-3 outline-none transition-all placeholder:opacity-30 text-sm resize-none h-20"
                                    placeholder="E.g. Prefer professional but friendly tone; prefer using React for frontend logic."
                                />
                            </div>
                        </div>

                    </div>

                    {/* Footer */}
                    <div className="p-6 border-t border-line/50 shrink-0 bg-white flex justify-end gap-3">
                        <button
                            onClick={onClose}
                            className="px-6 py-2.5 rounded-full font-medium opacity-60 hover:opacity-100 hover:bg-black/5 transition-all text-sm"
                        >
                            Cancel
                        </button>
                        <button
                            onClick={handleSave}
                            className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-6 py-2.5 rounded-full font-medium transition-all text-sm shadow-sm"
                        >
                            <Save className="w-4 h-4" />
                            Save Profile
                        </button>
                    </div>
                </motion.div>
            </div>
        </AnimatePresence>
    );
}
