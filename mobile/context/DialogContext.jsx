import React, { createContext, useContext, useState, useCallback } from 'react';
import CustomDialog from '../components/ui/CustomDialog';

const DialogContext = createContext(null);

export const DialogProvider = ({ children }) => {
  const [dialog, setDialog] = useState({
    visible: false,
    type: 'info',
    title: '',
    message: '',
    primaryText: 'OK',
    secondaryText: null,
    onPrimary: null,
    onSecondary: null,
    dismissible: true,
  });

  const hideDialog = useCallback(() => {
    setDialog((prev) => ({ ...prev, visible: false }));
  }, []);

  const showAlert = useCallback(({ type = 'info', title = 'Notice', message = '', primaryText = 'Got it', onClose }) => {
    setDialog({
      visible: true,
      type,
      title,
      message,
      primaryText,
      secondaryText: null,
      dismissible: true,
      onPrimary: () => {
        setDialog((prev) => ({ ...prev, visible: false }));
        if (onClose) onClose();
      },
      onSecondary: null,
    });
  }, []);

  const showConfirm = useCallback(({
    type = 'confirm',
    title = 'Confirm Action',
    message = '',
    confirmText = 'Confirm',
    cancelText = 'Cancel',
    onConfirm,
    onCancel,
  }) => {
    setDialog({
      visible: true,
      type,
      title,
      message,
      primaryText: confirmText,
      secondaryText: cancelText,
      dismissible: true,
      onPrimary: () => {
        setDialog((prev) => ({ ...prev, visible: false }));
        if (onConfirm) onConfirm();
      },
      onSecondary: () => {
        setDialog((prev) => ({ ...prev, visible: false }));
        if (onCancel) onCancel();
      },
    });
  }, []);

  return (
    <DialogContext.Provider value={{ showAlert, showConfirm, hideDialog }}>
      {children}
      <CustomDialog
        visible={dialog.visible}
        type={dialog.type}
        title={dialog.title}
        message={dialog.message}
        primaryText={dialog.primaryText}
        secondaryText={dialog.secondaryText}
        onPrimary={dialog.onPrimary}
        onSecondary={dialog.onSecondary}
        onClose={hideDialog}
        dismissible={dialog.dismissible}
      />
    </DialogContext.Provider>
  );
};

export const useDialog = () => {
  const ctx = useContext(DialogContext);
  if (!ctx) {
    return {
      showAlert: () => {},
      showConfirm: () => {},
      hideDialog: () => {},
    };
  }
  return ctx;
};

export default DialogContext;
