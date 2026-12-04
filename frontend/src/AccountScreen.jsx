import React, { useEffect, useId, useRef, useState } from "react";
import { CircleCheck, Eye, EyeOff } from "lucide-react";
import { FieldError, FlowBar, useApp, PrimaryButton, SecondaryButton } from "./common";
import { registerStudent, remote, signIn, signInWithGoogle } from "./store";

function AccountField({ label, error, hint, trailing, ...inputProps }) {
  const id = useId();
  const messageId = error || hint ? id + "-message" : undefined;
  return (
    <div className="accountField">
      <label htmlFor={id}>{label}</label>
      <div className={trailing ? "accountInputWithAction" : undefined}>
        <input {...inputProps} id={id} aria-invalid={error ? true : undefined} aria-describedby={messageId} />
        {trailing}
      </div>
      {error ? <FieldError id={messageId}>{error}</FieldError> : hint && <small id={messageId}>{hint}</small>}
    </div>
  );
}

export default function AccountScreen({ signup, onSwitch, onSuccess, loginContext }) {
  const { t, back, route } = useApp();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [shown, setShown] = useState(false);
  const [operator, setOperator] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState(false);
  const usernameField = useRef(null);
  const passwordField = useRef(null);
  const confirmationField = useRef(null);
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  const registering = signup && !created;
  const title = registering ? t("회원가입", "Create an account") : t("로그인", "Sign in");
  const messages = {
    username: t("아이디를 입력해 주세요. 영문·숫자·밑줄 3~32자이며 첫 글자는 영문 또는 숫자예요.",
      "Enter a username of 3–32 letters, numbers or underscores, starting with a letter or number."),
    password: registering
      ? t("비밀번호는 8자 이상, 최대 72바이트로 입력해 주세요.", "Use at least 8 characters and no more than 72 bytes.")
      : t("비밀번호를 입력해 주세요.", "Enter your password."),
    mismatch: t("두 비밀번호가 일치하지 않아요.", "The passwords do not match."),
    credentials: t("아이디 또는 비밀번호를 확인해 주세요.", "Check your username and password."),
    student_account_required: t("학생 계정으로 로그인해 주세요.", "Use a student account to log in."),
    operator_account_required: t("운영진 계정으로 로그인해 주세요.", "Use an operator account to log in."),
    invalid_signup: t("아이디와 비밀번호의 입력 조건을 확인해 주세요.", "Check the username and password requirements."),
    unavailable_id: t("사용할 수 없는 아이디예요. 다른 아이디를 입력해 주세요.", "This username is unavailable. Choose another."),
    rate_limit: t("잠시 후 다시 시도해 주세요.", "Too many attempts. Please try again later."),
    network: t("인증 서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.", "The account service is unavailable. Please try again later."),
    google: t("Google 로그인에 실패했어요. 다시 시도해 주세요.", "Google sign-in failed. Please try again."),
  };
  const invalidUsername = ["username", "unavailable_id", "credentials"].includes(error);
  const invalidPassword = ["password", "credentials"].includes(error);
  function fieldError(code, field) {
    setError(code);
    field.current?.focus();
  }
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const id = username.trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9_]{2,31}$/.test(id)) return fieldError("username", usernameField);
    if (!password || (registering && (password.length < 8 || new TextEncoder().encode(password).length > 72)))
      return fieldError("password", passwordField);
    if (registering && password !== confirmation) return fieldError("mismatch", confirmationField);
    setError("");
    setBusy(true);
    try {
      if (registering) {
        if (id === "admin") throw new Error("unavailable_id");
        await registerStudent(id, password);
        if (!alive.current) return;
        setUsername(id);
        setCreated(true);
        setShown(false);
        setPassword("");
        setConfirmation("");
        passwordField.current?.focus();
      } else {
        const account = await signIn(id, password, operator);
        if (alive.current) onSuccess(account);
      }
    } catch (e) {
      if (!alive.current) return;
      if (e.message === "unavailable_id") fieldError("unavailable_id", usernameField);
      else if (e.message === "credentials") {
        setShown(false);
        setPassword("");
        fieldError("credentials", passwordField);
      } else setError(Object.hasOwn(messages, e.message) ? e.message : "network");
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  async function startGoogleSignIn() {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      await signInWithGoogle(route.next, route.origin);
    } catch {
      if (alive.current) setError("google");
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  const toggle = (
    <button type="button" className="passwordToggle"
      aria-label={shown ? t("비밀번호 숨기기", "Hide password") : t("비밀번호 표시", "Show password")}
      aria-pressed={shown} onClick={() => setShown(!shown)}>
      {shown ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
    </button>
  );
  return (
    <main className="flowScreen accountPane">
      <FlowBar title={title} onBack={registering ? () => onSwitch(false) : back} />
      <form className="flowBody flowContent accountForm" noValidate onSubmit={submit} aria-label={title}>
        <h1 className="flowSrOnly">{title}</h1>
        {created && (
          <p className="accountCreated" role="status">
            <CircleCheck size={18} aria-hidden="true" />
            {t("계정이 만들어졌어요. 비밀번호를 입력해 로그인하세요.",
              "Account created. Enter your password to sign in.")}
          </p>
        )}
        {!registering && (
          <div className="accountModes" role="group" aria-label={t("계정 유형", "Account type")}>
            {[
              [false, t("학생 로그인", "Student login")],
              [true, t("운영진 로그인", "Operator login")],
            ].map(([isOperator, label]) => (
              <button key={label} type="button" aria-pressed={operator === isOperator} disabled={busy}
                onClick={() => {
                  if (operator === isOperator) return;
                  setOperator(isOperator);
                  setError("");
                  setShown(false);
                  setPassword("");
                }}>{label}</button>
            ))}
          </div>
        )}
        <div className="accountIntro">
          <p className="accountContext">
            {registering ? t("제보에 사용할 아이디와 비밀번호를 만들어 주세요.", "Create a username and password to submit reports.")
              : operator ? t("운영진 계정으로 로그인하면 검토 목록으로 이동해요.", "Sign in as an operator to open the review queue.")
              : loginContext || t("아이디와 비밀번호로 로그인해 주세요.", "Sign in with your username and password.")}
          </p>
        </div>
        <AccountField
          label={t("아이디", "Username")} type="text" ref={usernameField}
          autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username"
          value={username} required maxLength={32}
          hint={registering && t("영문·숫자·밑줄 3~32자. 첫 글자는 영문 또는 숫자예요.",
            "3–32 letters, numbers or underscores. Start with a letter or number.")}
          error={invalidUsername && error !== "credentials" && messages[error]}
          onChange={(e) => {
            setUsername(e.target.value);
            if (invalidUsername) setError("");
          }}
        />
        <AccountField
          label={t("비밀번호", "Password")} type={shown ? "text" : "password"}
          ref={passwordField} autoComplete={registering ? "new-password" : "current-password"}
          required value={password} trailing={toggle}
          hint={registering && t("8자 이상, 최대 72바이트", "At least 8 characters, up to 72 bytes")}
          error={invalidPassword && messages[error]}
          onChange={(e) => {
            setPassword(e.target.value);
            if (invalidPassword || error === "mismatch") setError("");
          }}
        />
        {registering && (
          <AccountField
            label={t("비밀번호 확인", "Confirm password")} type={shown ? "text" : "password"}
            ref={confirmationField} autoComplete="new-password" required value={confirmation}
            error={error === "mismatch" && messages.mismatch}
            onChange={(e) => {
              setConfirmation(e.target.value);
              if (error === "mismatch") setError("");
            }}
          />
        )}
        {error && !invalidUsername && !invalidPassword && error !== "mismatch" && (
          <p className="errorbanner" role="alert">{messages[error]}</p>
        )}
        <PrimaryButton type="submit" className="full" aria-busy={busy} disabled={busy}>
          {registering
            ? busy ? t("가입 중…", "Creating account…") : t("가입하기", "Create account")
            : busy ? t("로그인 중…", "Signing in…") : title}
        </PrimaryButton>
        {!registering && !operator && remote && (
          <SecondaryButton type="button" className="full" disabled={busy} onClick={startGoogleSignIn}>
            {t("Google로 로그인", "Sign in with Google")}
          </SecondaryButton>
        )}
        {!registering && !operator && (
          <div className="accountSignupLink">
            <span>{t("계정이 없나요?", "Need an account?")}</span>
            <button type="button" disabled={busy} onClick={() => onSwitch(true)}>
              {t("회원가입", "Create an account")}
            </button>
          </div>
        )}
      </form>
    </main>
  );
}
