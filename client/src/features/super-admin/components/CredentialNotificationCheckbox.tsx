import React from 'react';

interface CredentialNotificationCheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  usernameChanged: boolean;
  passwordChanged: boolean;
  email?: string | null;
}

/**
 * Shared checkbox shown in Admin/SuperAdmin user edit modals whenever either
 * the portal username or password has been modified.
 */
export const CredentialNotificationCheckbox: React.FC<CredentialNotificationCheckboxProps> = ({
  checked,
  onChange,
  usernameChanged,
  passwordChanged,
  email,
}) => {
  if (!usernameChanged && !passwordChanged) {
    return null;
  }

  const targetEmail = email?.trim() || 'the user';

  let enabledDescription = `An email with the username and new password will be sent to ${targetEmail}.`;
  if (usernameChanged && passwordChanged) {
    enabledDescription = `An email with the updated username and new password will be sent to ${targetEmail}.`;
  } else if (usernameChanged) {
    enabledDescription = `An email with the updated username will be sent to ${targetEmail}.`;
  }

  return (
    <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors select-none">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 w-4 h-4 text-blue-600 rounded border-slate-300 dark:border-slate-600 focus:ring-blue-500 cursor-pointer shrink-0"
      />
      <div className="flex-1 min-w-0">
        <span className="font-bold text-slate-800 dark:text-slate-200 block text-[11px]">
          Send credential update notification email to user
          {email?.trim() ? ` (${email.trim()})` : ''}
        </span>
        <span className="text-[10px] text-slate-500 dark:text-slate-400 block mt-0.5 leading-relaxed">
          {checked
            ? enabledDescription
            : 'No email will be sent. The credential changes will be saved silently.'}
        </span>
      </div>
    </label>
  );
};
