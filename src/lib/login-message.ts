export type LoginFailure = {
  message: string;
  status: number;
};

/**
 * Read the UnitedMasters login page and return a failure when it shows one.
 * The idle form mentions a password reset, so this only matches the messages
 * their sign-in actually displays after a submit.
 */
export function classifyLoginPage(text: string): LoginFailure | null {
  const page = text.replace(/\s+/g, " ");
  if (/email or password is invalid/i.test(page)) {
    return {
      status: 401,
      message: "That email or password wasn't accepted.",
    };
  }
  if (/email address is invalid/i.test(page)) {
    return {
      status: 400,
      message: "That email address isn't valid.",
    };
  }
  if (/6-digit code|verification code|multi-factor/i.test(page)) {
    return {
      status: 401,
      message:
        "This account asks for a verification code after the password. This sign-in can't enter that code.",
    };
  }
  if (/too many requests/i.test(page)) {
    return {
      status: 429,
      message: "UnitedMasters paused sign-in after too many attempts. Wait a bit, then try again.",
    };
  }
  if (/network error/i.test(page)) {
    return {
      status: 502,
      message: "UnitedMasters couldn't be reached. Try again.",
    };
  }
  if (/auth error/i.test(page)) {
    return {
      status: 502,
      message: "UnitedMasters blocked the sign-in check. Try again in a minute.",
    };
  }
  return null;
}
