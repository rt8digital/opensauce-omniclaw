import React, { useEffect, useState } from 'react';
import { Shield, AlertTriangle, CheckCircle, XCircle, Code, FileText } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface PermissionRequest {
    toolName: string;
    skillName: string;
    description: string;
    args: any;
    resolve: (approved: boolean) => void;
}

interface SkillPermissionDialogProps {
    requests: PermissionRequest[];
    onRespond: (index: number, approved: boolean) => void;
}

export default function SkillPermissionDialog({ requests, onRespond }: SkillPermissionDialogProps) {
    const [currentIndex, setCurrentIndex] = useState(0);
    const [showArgs, setShowArgs] = useState(false);

    useEffect(() => {
        // Reset to first request when new requests come in
        if (requests.length > 0 && currentIndex >= requests.length) {
            setCurrentIndex(0);
        }
    }, [requests.length]);

    if (requests.length === 0) return null;

    const currentRequest = requests[currentIndex];
    const isLastRequest = currentIndex === requests.length - 1;

    const handleResponse = (approved: boolean) => {
        onRespond(currentIndex, approved);
        if (!isLastRequest) {
            setCurrentIndex(currentIndex + 1);
        }
        setShowArgs(false);
    };

    const formatArgs = (args: any): string => {
        try {
            return JSON.stringify(args, null, 2);
        } catch {
            return String(args);
        }
    };

    return (
        <AnimatePresence>
            <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
            >
                <motion.div
                    initial={{ scale: 0.95, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.95, opacity: 0 }}
                    className="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden"
                >
                    {/* Header */}
                    <div className="bg-gradient-to-r from-amber-500 to-orange-500 px-6 py-4">
                        <div className="flex items-center gap-3">
                            <div className="bg-white/20 p-2 rounded-full">
                                <Shield className="w-6 h-6 text-white" />
                            </div>
                            <div>
                                <h3 className="text-white font-semibold text-lg">Permission Required</h3>
                                <p className="text-white/80 text-sm">
                                    Request {currentIndex + 1} of {requests.length}
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* Content */}
                    <div className="p-6 space-y-4">
                        {/* Alert Banner */}
                        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 flex items-start gap-3">
                            <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                            <div>
                                <p className="text-amber-800 text-sm font-medium">
                                    A skill is requesting permission to execute
                                </p>
                                <p className="text-amber-600 text-xs mt-1">
                                    Review the details before approving
                                </p>
                            </div>
                        </div>

                        {/* Skill Info */}
                        <div className="space-y-3">
                            <div className="flex items-center justify-between py-2 border-b border-gray-100">
                                <span className="text-sm text-gray-500">Skill</span>
                                <span className="text-sm font-medium text-gray-900">{currentRequest.skillName}</span>
                            </div>
                            <div className="flex items-center justify-between py-2 border-b border-gray-100">
                                <span className="text-sm text-gray-500">Tool</span>
                                <code className="text-sm font-mono bg-gray-100 px-2 py-1 rounded">
                                    {currentRequest.toolName}
                                </code>
                            </div>
                            <div className="py-2">
                                <span className="text-sm text-gray-500 block mb-1">Description</span>
                                <p className="text-sm text-gray-700">{currentRequest.description}</p>
                            </div>
                        </div>

                        {/* Arguments Toggle */}
                        <button
                            onClick={() => setShowArgs(!showArgs)}
                            className="flex items-center gap-2 text-sm text-gray-600 hover:text-gray-900 transition-colors"
                        >
                            <Code className="w-4 h-4" />
                            {showArgs ? 'Hide' : 'Show'} Arguments
                        </button>

                        {/* Arguments Display */}
                        <AnimatePresence>
                            {showArgs && (
                                <motion.div
                                    initial={{ height: 0, opacity: 0 }}
                                    animate={{ height: 'auto', opacity: 1 }}
                                    exit={{ height: 0, opacity: 0 }}
                                    className="overflow-hidden"
                                >
                                    <div className="bg-gray-900 rounded-lg p-4 overflow-x-auto">
                                        <pre className="text-xs text-green-400 font-mono">
                                            {formatArgs(currentRequest.args)}
                                        </pre>
                                    </div>
                                </motion.div>
                            )}
                        </AnimatePresence>

                        {/* Progress Bar */}
                        {requests.length > 1 && (
                            <div className="w-full bg-gray-200 rounded-full h-1.5 mt-4">
                                <div
                                    className="bg-gradient-to-r from-amber-500 to-orange-500 h-1.5 rounded-full transition-all"
                                    style={{ width: `${((currentIndex + 1) / requests.length) * 100}%` }}
                                />
                            </div>
                        )}
                    </div>

                    {/* Actions */}
                    <div className="p-6 pt-0 flex gap-3">
                        <button
                            onClick={() => handleResponse(false)}
                            className="flex-1 flex items-center justify-center gap-2 px-4 py-3 border border-gray-300 text-gray-700 rounded-xl hover:bg-gray-50 transition-colors"
                        >
                            <XCircle className="w-5 h-5" />
                            <span className="font-medium">Deny</span>
                        </button>
                        <button
                            onClick={() => handleResponse(true)}
                            className="flex-1 flex items-center justify-center gap-2 px-4 py-3 bg-gradient-to-r from-emerald-500 to-teal-500 text-white rounded-xl hover:from-emerald-600 hover:to-teal-600 transition-all shadow-lg shadow-emerald-500/25"
                        >
                            <CheckCircle className="w-5 h-5" />
                            <span className="font-medium">Allow</span>
                        </button>
                    </div>
                </motion.div>
            </motion.div>
        </AnimatePresence>
    );
}
