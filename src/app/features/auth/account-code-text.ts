import type { CodePurpose } from '../../core/auth/account-code.service';

/** All text of the code pages, in one place so that it can be translated. */
export const ACCOUNT_CODE_TEXT = {
  purposes: {
    login: {
      title: 'Log in with a code',
      intro: 'Enter your email address. We will send you a code, so you do not need your password.',
      choosePassword: 'Set your password',
      choosePasswordIntro: 'One more step: choose a password for your Vowed account.',
      finish: 'Save and log in',
      useLoginTitle: 'Log in with your password',
      useLogin: 'This account can only log in with its password.',
    },
    register: {
      title: 'Create your account',
      intro: 'Enter your email address. We will send you a code to check that it is yours.',
      choosePassword: 'Finish your account',
      choosePasswordIntro: 'Your email address is confirmed. Choose a password for your account.',
      finish: 'Create account',
      useLoginTitle: 'Log in with your password',
      useLogin: 'This email address already has an account, which logs in with its password.',
    },
    recover: {
      title: 'Reset your password',
      intro: 'Enter your email address. We will send you a code to choose a new password.',
      choosePassword: 'Choose a new password',
      choosePasswordIntro:
        'Your email address is confirmed. Your old password works until you save.',
      finish: 'Save new password',
      useLoginTitle: 'Your new password is saved',
      useLogin: 'Log in with your email address and your new password.',
    },
  } satisfies Record<CodePurpose, Record<string, string>>,
  invalidEmail: 'Enter an email address, such as you@example.com.',
  invalidCode: 'Enter the 8 digits from the email.',
  missingName: 'Enter your name.',
  invalidName: 'Use a name of at most 120 characters.',
  newCodeSent: 'We asked for a new code. Use the one in the newest email.',
  waitForCode: (seconds: number) =>
    seconds > 0
      ? `We just sent a code to this address. You can ask for another in ${seconds} seconds.`
      : 'Too many codes were requested. Wait a minute and try again.',
  waitForCheck: 'Too many attempts. Wait a few minutes and try again.',
  wrongCode: 'This code is wrong or no longer works. Use the newest email, or send a new code.',
  deactivated: 'This account is deactivated. Contact Vowed for help.',
  samePassword: 'This is already your password. Choose a different one.',
  startAgain: 'This took too long or your code was replaced. Start again with a new code.',
  otherLogin: 'Another account logged in to Vowed in this browser. Check which account to use.',
  unavailable: 'Vowed cannot be reached. Check your connection and try again.',
  whatsapp: 'Hello Dua Dara, I would like to create a Vowed account.',
};
