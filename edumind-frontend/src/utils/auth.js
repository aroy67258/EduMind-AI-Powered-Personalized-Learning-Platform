export const DEMO_ENROLLMENT = "2023CSD0517";
export const DEMO_PASSWORD = "12345";
export const STUDENT_CONTEXT_KEY = "edumindStudentContext";
export const AUTH_FLAG_KEY = "edumindIsAuthenticated";

export function isAuthenticated() {
  return localStorage.getItem(AUTH_FLAG_KEY) === "true";
}

export function getStudentContext() {
  try {
    return JSON.parse(localStorage.getItem(STUDENT_CONTEXT_KEY)) || null;
  } catch {
    return null;
  }
}

export function loginStudent(studentContext) {
  localStorage.setItem(STUDENT_CONTEXT_KEY, JSON.stringify(studentContext));
  localStorage.setItem(AUTH_FLAG_KEY, "true");
}

export function logoutStudent() {
  localStorage.removeItem(STUDENT_CONTEXT_KEY);
  localStorage.removeItem(AUTH_FLAG_KEY);
}
