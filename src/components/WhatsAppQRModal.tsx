import React, { useEffect, useState } from 'react';
import { X, RefreshCw, Smartphone, CheckCircle, AlertCircle, Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface WhatsAppQRModalProps {
    isOpen: boolean;
    qrCode: string | null;
    connectionState: string;
    reconnectAttempt?: number;
    maxReconnectAttempts?: number;
    onClose: () => void;
    onRetry: () => void;
    onLogout?: () => void;
}

export default function WhatsAppQRModal({
    isOpen,
    qrCode,
    connectionState,
    reconnectAttempt = 0,
    maxReconnectAttempts = 5,
    onClose,
    onRetry,
    onLogout,
}: WhatsAppQRModalProps) {
    const [timeLeft, setTimeLeft] = useState(60);
    const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
    const [isGeneratingQr, setIsGeneratingQr] = useState(false);

    // Generate QR code locally using Electron API
    useEffect(() => {
        if (!qrCode || connectionState !== 'qr_ready') {
            setQrDataUrl(null);
            return;
        }

        const generateQR = async () => {
            setIsGeneratingQr(true);
            try {
                const electronAPI = (window as any).electronAPI;
                if (electronAPI?.generateQRCode) {
                    const result = await electronAPI.generateQRCode(qrCode, {
                        width: 256,
                        margin: 2,
                        color: {
                            dark: '#000000',
                            light: '#ffffff'
                        }
                    });
                    if (result.success) {
                        setQrDataUrl(result.dataUrl);
                    }
                } else {
                    // Fallback to external API if Electron API not available
                    setQrDataUrl(`https://api.qrserver.com/v1/create-qr-code/?size=256x256&data=${encodeURIComponent(qrCode)}`);
                }
            } catch (error) {
                console.error('Failed to generate QR code:', error);
                // Fallback to external API
                setQrDataUrl(`https://api.qrserver.com/v1/create-qr-code/?size=256x256&data=${encodeURIComponent(qrCode)}`);
            } finally {
                setIsGeneratingQr(false);
            }
        };

        generateQR();
    }, [qrCode, connectionState]);

    // Countdown timer for QR code expiration
    useEffect(() => {
        if (!isOpen || !qrCode || connectionState !== 'qr_ready') return;

        setTimeLeft(60);
        const timer = setInterval(() => {
            setTimeLeft((prev) => {
                if (prev <= 1) {
                    clearInterval(timer);
                    return 0;
                }
                return prev - 1;
            });
        }, 1000);

        return () => clearInterval(timer);
    }, [isOpen, qrCode, connectionState]);

    if (!isOpen) return null;

    const getStatusContent = () => {
        switch (connectionState) {
            case 'connecting':
                return (
                    <div className="flex flex-col items-center gap-4 py-8">
                        <Loader2 className="w-12 h-12 text-green-500 animate-spin" />
                        <p className="text-gray-600">Connecting to WhatsApp...</p>
                    </div>
                );

            case 'qr_ready':
                return (
                    <>
                        <div className="bg-white p-4 rounded-lg inline-block shadow-lg">
                            {qrDataUrl && !isGeneratingQr ? (
                                <img
                                    src={qrDataUrl}
                                    alt="WhatsApp QR Code"
                                    className="w-64 h-64"
                                />
                            ) : (
                                <div className="w-64 h-64 bg-gray-100 flex items-center justify-center">
                                    <Loader2 className="w-8 h-8 text-gray-400 animate-spin" />
                                </div>
                            )}
                        </div>
                        <div className="text-center mt-4">
                            <p className="text-sm text-gray-600">
                                Scan this QR code with WhatsApp on your phone
                            </p>
                            <p className="text-xs text-gray-400 mt-1">
                                Settings → Linked Devices → Link a Device
                            </p>
                            {timeLeft > 0 && (
                                <p className="text-xs text-amber-600 mt-2">
                                    QR code expires in {timeLeft} seconds
                                </p>
                            )}
                            {timeLeft === 0 && (
                                <p className="text-xs text-red-500 mt-2">
                                    QR code expired. Click retry to generate a new one.
                                </p>
                            )}
                        </div>
                    </>
                );

            case 'connected':
                return (
                    <div className="flex flex-col items-center gap-4 py-8">
                        <div className="bg-green-100 p-4 rounded-full">
                            <CheckCircle className="w-12 h-12 text-green-500" />
                        </div>
                        <div className="text-center">
                            <p className="text-lg font-medium text-gray-900">Connected!</p>
                            <p className="text-sm text-gray-500 mt-1">
                                WhatsApp is now linked and ready to use
                            </p>
                        </div>
                    </div>
                );

            case 'reconnecting':
                return (
                    <div className="flex flex-col items-center gap-4 py-8">
                        <Loader2 className="w-12 h-12 text-amber-500 animate-spin" />
                        <div className="text-center">
                            <p className="text-gray-600">Reconnecting...</p>
                            <p className="text-xs text-gray-400 mt-1">
                                Attempt {reconnectAttempt} of {maxReconnectAttempts}
                            </p>
                        </div>
                    </div>
                );

            case 'logged_out':
                return (
                    <div className="flex flex-col items-center gap-4 py-8">
                        <div className="bg-red-100 p-4 rounded-full">
                            <AlertCircle className="w-12 h-12 text-red-500" />
                        </div>
                        <div className="text-center">
                            <p className="text-lg font-medium text-gray-900">Logged Out</p>
                            <p className="text-sm text-gray-500 mt-1">
                                You have been logged out from WhatsApp
                            </p>
                        </div>
                    </div>
                );

            case 'error':
                return (
                    <div className="flex flex-col items-center gap-4 py-8">
                        <div className="bg-red-100 p-4 rounded-full">
                            <AlertCircle className="w-12 h-12 text-red-500" />
                        </div>
                        <div className="text-center">
                            <p className="text-lg font-medium text-gray-900">Connection Error</p>
                            <p className="text-sm text-gray-500 mt-1">
                                Failed to connect to WhatsApp
                            </p>
                        </div>
                    </div>
                );

            default:
                return (
                    <div className="flex flex-col items-center gap-4 py-8">
                        <Loader2 className="w-12 h-12 text-gray-400 animate-spin" />
                        <p className="text-gray-600">Initializing...</p>
                    </div>
                );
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
                    className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden"
                >
                    {/* Header */}
                    <div className="bg-gradient-to-r from-green-500 to-emerald-500 px-6 py-4">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-3">
                                <div className="bg-white/20 p-2 rounded-full">
                                    <Smartphone className="w-6 h-6 text-white" />
                                </div>
                                <div>
                                    <h3 className="text-white font-semibold text-lg">Connect WhatsApp</h3>
                                    <p className="text-white/80 text-xs">
                                        {connectionState === 'connected'
                                            ? 'Successfully connected'
                                            : 'Link your WhatsApp account'}
                                    </p>
                                </div>
                            </div>
                            <button
                                onClick={onClose}
                                className="p-1 hover:bg-white/20 rounded-full transition-colors"
                            >
                                <X className="w-5 h-5 text-white" />
                            </button>
                        </div>
                    </div>

                    {/* Content */}
                    <div className="p-6">
                        {getStatusContent()}

                        {/* Progress bar for reconnecting */}
                        {connectionState === 'reconnecting' && (
                            <div className="mt-4">
                                <div className="w-full bg-gray-200 rounded-full h-2">
                                    <div
                                        className="bg-amber-500 h-2 rounded-full transition-all duration-300"
                                        style={{
                                            width: `${(reconnectAttempt / maxReconnectAttempts) * 100}%`,
                                        }}
                                    />
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Actions */}
                    <div className="p-6 pt-0 flex gap-2">
                        {connectionState === 'connected' ? (
                            <>
                                {onLogout && (
                                    <button
                                        onClick={onLogout}
                                        className="flex-1 px-4 py-3 bg-red-100 text-red-600 rounded-xl hover:bg-red-200 transition-colors font-medium"
                                    >
                                        Logout
                                    </button>
                                )}
                                <button
                                    onClick={onClose}
                                    className="flex-1 px-4 py-3 bg-gradient-to-r from-green-500 to-emerald-500 text-white rounded-xl hover:from-green-600 hover:to-emerald-600 transition-all font-medium"
                                >
                                    Done
                                </button>
                            </>
                        ) : (
                            <>
                                <button
                                    onClick={onRetry}
                                    disabled={connectionState === 'connecting' || connectionState === 'reconnecting'}
                                    className="flex-1 px-4 py-3 bg-gray-100 text-gray-700 rounded-xl hover:bg-gray-200 transition-colors font-medium disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                                >
                                    <RefreshCw className="w-4 h-4" />
                                    Retry
                                </button>
                                <button
                                    onClick={onClose}
                                    className="flex-1 px-4 py-3 bg-gradient-to-r from-green-500 to-emerald-500 text-white rounded-xl hover:from-green-600 hover:to-emerald-600 transition-all font-medium"
                                >
                                    Cancel
                                </button>
                            </>
                        )}
                    </div>

                    {/* Tips */}
                    {connectionState === 'qr_ready' && (
                        <div className="px-6 pb-6">
                            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
                                <p className="text-xs text-blue-700">
                                    <strong>Tip:</strong> Make sure your phone has an active internet connection.
                                    The QR code refreshes every 60 seconds.
                                </p>
                            </div>
                        </div>
                    )}
                </motion.div>
            </motion.div>
        </AnimatePresence>
    );
}
