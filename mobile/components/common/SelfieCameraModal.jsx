import React, { useRef, useState, useEffect } from 'react';
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Feather, Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function SelfieCameraModal({
  visible,
  actionLabel = 'Check In',
  submitting = false,
  onCapture,
  onClose,
}) {
  const insets = useSafeAreaInsets();
  const cameraRef = useRef(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [flash, setFlash] = useState('off');
  const [taking, setTaking] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [captureError, setCaptureError] = useState(null);
  const autoRequestedRef = useRef(false);

  useEffect(() => {
    if (visible && permission && !permission.granted && permission.canAskAgain !== false && !autoRequestedRef.current) {
      autoRequestedRef.current = true;
      void requestPermission();
    }
    if (!visible) {
      autoRequestedRef.current = false;
      setTaking(false);
      setCameraReady(false);
      setCaptureError(null);
      setFlash('off');
    }
  }, [visible, permission, requestPermission]);

  const handleTakeSelfie = async () => {
    if (!cameraRef.current || !cameraReady || taking || submitting) return;
    try {
      setCaptureError(null);
      setTaking(true);
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.65,
        base64: true,
        skipProcessing: false,
        shutterSound: false,
        mirror: true,
      });
      if (photo?.base64) {
        await onCapture?.(`data:image/jpeg;base64,${photo.base64}`);
      } else {
        setCaptureError('Could not capture selfie image. Please try again.');
        setTaking(false);
      }
    } catch {
      setCaptureError('Camera failed to capture selfie. Please try again.');
      setTaking(false);
    }
  };

  const busy = taking || submitting;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => !busy && onClose?.()}>
      <View style={styles.container}>
        {!permission ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color="#FFFFFF" />
          </View>
        ) : !permission.granted ? (
          <View style={styles.center}>
            <Feather name="camera-off" size={44} color="#94A3B8" />
            <Text style={styles.permTitle}>Camera Permission Required</Text>
            <Text style={styles.permSub}>
              Please allow camera access to take a selfie for {actionLabel}.
            </Text>
            <TouchableOpacity style={styles.permBtn} onPress={requestPermission}>
              <Text style={styles.permBtnText}>Allow Camera</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.cancelLink} onPress={onClose}>
              <Text style={styles.cancelLinkText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <CameraView
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            facing="front"
            mirror={true}
            flash={flash}
            onCameraReady={() => setCameraReady(true)}
          >
            {/* Top Bar: Close (left) & Flash toggle (right) */}
            <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 16) + 8 }]}>
              <TouchableOpacity
                style={styles.iconBtn}
                disabled={busy}
                onPress={onClose}
                activeOpacity={0.75}
              >
                <Feather name="x" size={22} color="#FFFFFF" />
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.iconBtn, flash === 'on' && styles.flashActive]}
                disabled={busy}
                onPress={() => setFlash((f) => (f === 'off' ? 'on' : 'off'))}
                activeOpacity={0.75}
              >
                <Ionicons
                  name={flash === 'on' ? 'flash' : 'flash-off'}
                  size={20}
                  color={flash === 'on' ? '#FACC15' : '#FFFFFF'}
                />
              </TouchableOpacity>
            </View>

            {/* Bottom Bar: Error banner (if any) + Shutter Button */}
            <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 24) + 16 }]}>
              {captureError ? (
                <View style={styles.errorBanner}>
                  <Text style={styles.errorBannerText}>{captureError}</Text>
                </View>
              ) : null}
              <TouchableOpacity
                style={[styles.shutterOuter, (busy || !cameraReady) && { opacity: 0.5 }]}
                disabled={busy || !cameraReady}
                onPress={handleTakeSelfie}
                activeOpacity={0.8}
              >
                <View style={styles.shutterInner} />
              </TouchableOpacity>
            </View>

            {/* Loading Overlay after capture */}
            {busy && (
              <View style={styles.loadingOverlay}>
                <ActivityIndicator size="large" color="#FFFFFF" />
                <Text style={styles.loadingText}>
                  {submitting ? `Marking ${actionLabel}...` : 'Processing selfie...'}
                </Text>
              </View>
            )}
          </CameraView>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 12 },
  permTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '700', marginTop: 8 },
  permSub: { color: '#94A3B8', fontSize: 13, textAlign: 'center', lineHeight: 20 },
  permBtn: { marginTop: 8, backgroundColor: '#DC2626', paddingHorizontal: 24, paddingVertical: 12, borderRadius: 12 },
  permBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  cancelLink: { marginTop: 8, padding: 8 },
  cancelLinkText: { color: '#94A3B8', fontSize: 13, fontWeight: '600' },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  flashActive: {
    backgroundColor: 'rgba(250,204,21,0.2)',
    borderWidth: 1,
    borderColor: '#FACC15',
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterOuter: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  shutterInner: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#FFFFFF',
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  errorBanner: {
    marginBottom: 14,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(220, 38, 38, 0.9)',
    maxWidth: '85%',
  },
  errorBannerText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '600',
    textAlign: 'center',
  },
  loadingText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});
