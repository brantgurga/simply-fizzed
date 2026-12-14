// Copyright (C) 2026 Brant Langer Gurganus
// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for copying terms.

import type { ReactNode } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CssBaseline from "@mui/material/CssBaseline";
import { createTheme, getContrastRatio, ThemeProvider } from "@mui/material/styles";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { brand } from "./branding";
import theme, { rootBeerPalettes } from "./theme";

const auth = vi.hoisted(() => ({
  currentUser: null as {
    uid: string;
    displayName: string | null;
    email: string | null;
  } | null,
  signOut: vi.fn(),
  addLocation: vi.fn(),
  savePublicProfile: vi.fn(),
  isFirestoreAvailable: vi.fn(),
  refreshAuthorization: vi.fn(),
  authorization: {
    moderator: false,
    operator: false,
    restricted: false,
    canWriteCommunity: true,
    canManageUsers: false,
    evaluatedAt: "2026-10-03T12:00:00.000Z",
    restriction: null as null | { publicReason: string },
    source: "server" as const,
  },
}));

vi.mock("./firebase", () => ({
  app: {},
  auth: {},
  db: {},
  functions: {},
  isFirestoreAvailable: auth.isFirestoreAvailable,
}));
vi.mock("./authorization", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./authorization")>()),
  useAuthorization: () => ({
    authorization: auth.currentUser === null ? null : auth.authorization,
    loading: false,
    refresh: auth.refreshAuthorization,
  }),
}));
vi.mock("./management/UserManagement", () => ({
  default: () => <section aria-label="User management page">User management</section>,
}));
vi.mock("firebase/auth", () => ({
  onAuthStateChanged: vi.fn((_auth, listener: (user: typeof auth.currentUser) => void) => {
    listener(auth.currentUser);
    return vi.fn();
  }),
  signOut: auth.signOut,
}));
vi.mock("@firebase-oss/ui-core", () => ({ initializeUI: vi.fn(() => ({})) }));
vi.mock("./location/LocationInput", () => ({
  default: ({ onResolveError }: { onResolveError: () => void }) => (
    <button onClick={onResolveError}>Fail location search</button>
  ),
}));
vi.mock("./location/addLocation", () => ({ addLocation: auth.addLocation }));
vi.mock("./rating/ratings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./rating/ratings")>()),
  savePublicProfile: auth.savePublicProfile,
}));
vi.mock("./location/AddLocationForm", async (importOriginal) => ({
  ISSUE_REPORT_URL: (await importOriginal<typeof import("./location/AddLocationForm")>())
    .ISSUE_REPORT_URL,
  default: ({
    onSave,
    onAdded,
  }: {
    onSave: (input: {
      name: string;
      street: string;
      city: string;
      state: string;
      postalCode: string;
    }) => Promise<void>;
    onAdded: (name: string) => void;
  }) => (
    <section aria-label="Add location form">
      <button
        onClick={() => {
          void onSave({
            name: "Corner Shop",
            street: "1 Main St",
            city: "Kansas City",
            state: "MO",
            postalCode: "64106",
          }).then(() => onAdded("Corner Shop"));
        }}
      >
        Save location
      </button>
    </section>
  ),
}));
vi.mock("@firebase-oss/ui-react", () => ({
  FirebaseUIProvider: ({ children }: { children: ReactNode }) => children,
  SignInAuthScreen: ({
    onForgotPasswordClick,
    onSignUpClick,
  }: {
    onForgotPasswordClick: () => void;
    onSignUpClick: () => void;
  }) => (
    <section aria-label="FirebaseUI sign in">
      <h2>Sign in</h2>
      <label>
        Email
        <input type="email" />
      </label>
      <label>
        Password
        <input type="password" />
      </label>
      <button onClick={onForgotPasswordClick}>Forgot password?</button>
      <button onClick={onSignUpClick}>Create an account</button>
    </section>
  ),
  ForgotPasswordAuthScreen: ({ onBackToSignInClick }: { onBackToSignInClick: () => void }) => (
    <section aria-label="FirebaseUI forgot password">
      <h2>Reset password</h2>
      <label>
        Email
        <input type="email" />
      </label>
      <button onClick={onBackToSignInClick}>Back to sign in</button>
    </section>
  ),
  SignUpAuthScreen: ({ onSignInClick }: { onSignInClick: () => void }) => (
    <section aria-label="FirebaseUI sign up">
      <h2>Create an account</h2>
      <label>
        Email
        <input type="email" />
      </label>
      <label>
        Password
        <input type="password" />
      </label>
      <button onClick={onSignInClick}>Use an existing account</button>
    </section>
  ),
}));

describe("App", () => {
  beforeEach(() => {
    auth.currentUser = null;
    auth.signOut.mockReset();
    auth.addLocation.mockReset();
    auth.addLocation.mockResolvedValue(undefined);
    auth.savePublicProfile.mockReset();
    auth.savePublicProfile.mockResolvedValue(undefined);
    auth.isFirestoreAvailable.mockReset();
    auth.isFirestoreAvailable.mockResolvedValue(true);
    auth.refreshAuthorization.mockReset();
    Object.assign(auth.authorization, {
      moderator: false,
      operator: false,
      restricted: false,
      canWriteCommunity: true,
      canManageUsers: false,
      evaluatedAt: "2026-10-03T12:00:00.000Z",
      restriction: null,
      source: "server",
    });
    window.localStorage.clear();
    window.history.replaceState(null, "", "#/");
  });

  it("provides accessible root beer palettes selected by the device color scheme", () => {
    expect(theme).toHaveProperty("colorSchemes.light.palette.mode", "light");
    expect(theme).toHaveProperty("colorSchemes.dark.palette.mode", "dark");
    expect(theme).toHaveProperty("colorSchemeSelector", "media");

    for (const mode of ["light", "dark"] as const) {
      const palette = rootBeerPalettes[mode].palette;
      expect(
        getContrastRatio(palette.text.primary, palette.background.default),
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        getContrastRatio(palette.text.secondary, palette.background.default),
      ).toBeGreaterThanOrEqual(4.5);
      expect(getContrastRatio(palette.divider, palette.background.paper)).toBeGreaterThanOrEqual(3);

      for (const role of ["primary", "secondary", "success", "warning", "error", "info"] as const) {
        expect(
          getContrastRatio(palette[role].main, palette[role].contrastText),
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("maps FirebaseUI onto the active MUI color scheme", () => {
    expect(theme.components?.MuiCssBaseline?.styleOverrides).toMatchObject({
      ":root": {
        "--fui-primary": "var(--mui-palette-primary-main)",
        "--fui-primary-surface": "var(--mui-palette-primary-contrastText)",
        "--fui-text": "var(--mui-palette-text-primary)",
        "--fui-background": "var(--mui-palette-background-paper)",
        "--fui-input": "var(--mui-palette-divider)",
        "--fui-error": "var(--mui-palette-error-main)",
      },
    });
  });

  it("maps the custom map popup onto the active MUI color scheme", () => {
    expect(theme.components?.MuiCssBaseline?.styleOverrides).toMatchObject({
      ".catalog-map-popup": {
        backgroundColor: "var(--mui-palette-background-paper)",
        color: "var(--mui-palette-text-primary)",
      },
      ".catalog-map-popup__anchor::after": {
        borderTop: "10px solid var(--mui-palette-background-paper)",
      },
      ".catalog-map-popup a": {
        color: "var(--mui-palette-primary-main)",
      },
      ".catalog-map-popup__close": {
        color: "var(--mui-palette-text-primary)",
      },
    });

    for (const mode of ["light", "dark"] as const) {
      const schemeTheme = createTheme({
        cssVariables: true,
        palette: rootBeerPalettes[mode].palette,
        components: theme.components,
      });
      const { unmount } = render(
        <ThemeProvider theme={schemeTheme}>
          <CssBaseline />
          <section className="catalog-map-popup" aria-label={`${mode} popup`}>
            <a href="#test">Test link</a>
            <button className="catalog-map-popup__close">×</button>
          </section>
        </ThemeProvider>,
      );
      expect(screen.getByRole("region", { name: `${mode} popup` })).toBeInTheDocument();
      const rootStyle = getComputedStyle(document.documentElement);
      expect(rootStyle.getPropertyValue("--mui-palette-background-paper")).toBe(
        rootBeerPalettes[mode].palette.background.paper,
      );
      expect(rootStyle.getPropertyValue("--mui-palette-text-primary")).toBe(
        rootBeerPalettes[mode].palette.text.primary,
      );
      unmount();
    }
  });

  it("uses FirebaseUI autocomplete attributes for every email and password screen", async () => {
    const firebaseUiWarning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { deleteApp, initializeApp } =
      await vi.importActual<typeof import("firebase/app")>("firebase/app");
    const { initializeAuth, inMemoryPersistence } =
      await vi.importActual<typeof import("firebase/auth")>("firebase/auth");
    const { initializeUI } =
      await vi.importActual<typeof import("@firebase-oss/ui-core")>("@firebase-oss/ui-core");
    const { FirebaseUIProvider, ForgotPasswordAuthScreen, SignInAuthScreen, SignUpAuthScreen } =
      await vi.importActual<typeof import("@firebase-oss/ui-react")>("@firebase-oss/ui-react");
    const testApp = initializeApp(
      { apiKey: "test-api-key", projectId: "demo-simply-fizzed" },
      "autocomplete-attributes-test",
    );
    const ui = initializeUI(
      { app: testApp, auth: initializeAuth(testApp, { persistence: inMemoryPersistence }) },
      "autocomplete-attributes-test",
    );
    const screenFor = (authScreen: ReactNode) => (
      <FirebaseUIProvider ui={ui}>{authScreen}</FirebaseUIProvider>
    );
    const { container, rerender, unmount } = render(screenFor(<SignInAuthScreen />));

    expect(container.querySelector('input[type="email"]')).toHaveAttribute(
      "autocomplete",
      "username",
    );
    expect(container.querySelector('input[type="password"]')).toHaveAttribute(
      "autocomplete",
      "current-password",
    );

    rerender(screenFor(<ForgotPasswordAuthScreen />));
    expect(container.querySelector('input[type="email"]')).toHaveAttribute(
      "autocomplete",
      "username",
    );

    rerender(screenFor(<SignUpAuthScreen />));
    expect(container.querySelector('input[type="email"]')).toHaveAttribute(
      "autocomplete",
      "username",
    );
    expect(container.querySelector('input[type="password"]')).toHaveAttribute(
      "autocomplete",
      "new-password",
    );

    unmount();
    await deleteApp(testApp);
    await waitFor(() =>
      expect(firebaseUiWarning).toHaveBeenCalledWith(
        expect.stringContaining("auth/operation-not-supported-in-this-environment"),
      ),
    );
    firebaseUiWarning.mockRestore();
  });

  it("keeps browsing available without signing in", () => {
    render(<App />);

    expect(screen.getByRole("heading", { name: brand.name })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Source" })).toHaveAttribute("href", brand.sourceUrl);
    expect(screen.getByRole("link", { name: /AGPL-3.0-only license/i })).toHaveAttribute(
      "href",
      brand.licenseUrl,
    );
    expect(
      screen.getByText("Find soda near you. Set your location to start searching."),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeVisible();
  });

  it("offers Locations and Sodas as primary app bar navigation", async () => {
    const mobileTheme = createTheme({
      breakpoints: { values: { xs: 0, sm: 600, md: 1200, lg: 1440, xl: 1536 } },
    });
    const user = userEvent.setup();
    render(
      <ThemeProvider theme={mobileTheme}>
        <App />
      </ThemeProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Open navigation menu" }));

    expect(screen.getByRole("menuitem", { name: "Locations" })).toHaveAttribute("href", "#/");
    expect(screen.getByRole("menuitem", { name: "Locations" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("menuitem", { name: "Sodas" })).toHaveAttribute("href", "#/sodas");
    expect(screen.getByRole("menuitem", { name: "Sodas" })).not.toHaveAttribute("aria-current");

    await user.click(screen.getByRole("menuitem", { name: "Locations" }));

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("surfaces an unavailable Firestore backend before a search starts", async () => {
    auth.isFirestoreAvailable.mockResolvedValue(false);

    render(<App />);

    expect(await screen.findByText(/soda data is currently unavailable/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /report it/i })).toHaveAttribute(
      "href",
      brand.issuesUrl,
    );
    expect(screen.queryByText(/no soda found/i)).not.toBeInTheDocument();
  });

  it("removes the backend alert when cached offline browsing takes over", async () => {
    auth.isFirestoreAvailable.mockResolvedValue(false);
    render(<App />);
    await screen.findByText(/soda data is currently unavailable/i);

    act(() => {
      window.dispatchEvent(new Event("offline"));
    });

    expect(screen.queryByText(/soda data is currently unavailable/i)).not.toBeInTheDocument();
  });

  it("hides a stale search center when location resolution fails", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(
      "simply-fizzed:last-search-center",
      JSON.stringify({ lat: 39.7684, lng: -86.1581 }),
    );
    render(<App />);

    expect(screen.getByText("Searching near 39.7684, -86.1581.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Fail location search" }));
    expect(screen.queryByText(/searching near/i)).not.toBeInTheDocument();
    expect(window.localStorage.getItem("simply-fizzed:last-search-center")).toBe(
      JSON.stringify({ lat: 39.7684, lng: -86.1581 }),
    );
  });

  it("takes a guest directly to sign-up before adding a location", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "Add a location" }));

    expect(await screen.findByLabelText("FirebaseUI sign up")).toBeVisible();
    expect(screen.getByRole("button", { name: "Back to browsing" })).toBeVisible();
  });

  it("opens centered FirebaseUI and switches between authentication modes", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "Sign in" }));
    const signInScreen = await screen.findByLabelText("FirebaseUI sign in");
    expect(signInScreen).toBeVisible();
    expect(signInScreen.parentElement).toHaveStyle({
      display: "flex",
      justifyContent: "center",
      width: "100%",
    });
    expect(screen.getAllByRole("heading", { name: "Sign in" })).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "Forgot password?" }));
    expect(screen.getByLabelText("FirebaseUI forgot password")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Reset password" })).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Back to sign in" }));
    expect(screen.getByLabelText("FirebaseUI sign in")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Create an account" }));
    expect(screen.getByLabelText("FirebaseUI sign up")).toBeVisible();
    expect(screen.getAllByRole("heading", { name: "Create an account" })).toHaveLength(1);
  });

  it("allows an authenticated fan to add an attributed location", async () => {
    auth.currentUser = { uid: "fan-123", displayName: null, email: "fan@example.com" };
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "Add a location" }));
    expect(screen.getByLabelText("Add location form")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Save location" }));
    expect(auth.addLocation).toHaveBeenCalledWith(
      {},
      expect.anything(),
      { id: "fan-123", name: "fa…@example.com" },
      expect.objectContaining({ name: "Corner Shop" }),
    );
    expect(await screen.findByText("Thanks — Corner Shop was added.")).toBeVisible();
  });

  it("suppresses community controls while restricted without suppressing personal identity", () => {
    auth.currentUser = { uid: "fan-123", displayName: "Soda Fan", email: "fan@example.com" };
    Object.assign(auth.authorization, {
      restricted: true,
      canWriteCommunity: false,
      restriction: { publicReason: "Pause inaccurate additions" },
    });

    render(<App />);

    expect(screen.getByText(/community contributions are restricted/i)).toHaveTextContent(
      "Pause inaccurate additions",
    );
    expect(screen.queryByRole("button", { name: "Add a location" })).not.toBeInTheDocument();
    expect(screen.getByText("Soda Fan")).toBeVisible();
  });

  it("gates the management route and navigation with server-confirmed capability", () => {
    auth.currentUser = { uid: "operator-uid", displayName: "Operator", email: null };
    Object.assign(auth.authorization, { operator: true, canManageUsers: true });
    window.history.replaceState(null, "", "#/manage/users");

    render(<App />);

    expect(screen.getByRole("link", { name: "Manage users" })).toHaveAttribute(
      "href",
      "#/manage/users",
    );
    expect(screen.getByLabelText("User management page")).toBeVisible();
  });

  it("waits for public profile provisioning before linking to it", async () => {
    auth.currentUser = { uid: "fan-123", displayName: null, email: "fan@example.com" };
    let finishProfile: (() => void) | undefined;
    auth.savePublicProfile.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finishProfile = resolve;
        }),
    );
    render(<App />);

    expect(screen.queryByRole("link", { name: "fan@example.com" })).not.toBeInTheDocument();
    finishProfile?.();
    expect(await screen.findByRole("link", { name: "fan@example.com" })).toHaveAttribute(
      "href",
      "#/profiles/fan-123",
    );
  });

  it("shows the authenticated user and allows sign-out", async () => {
    auth.currentUser = { uid: "fan-123", displayName: null, email: "fan@example.com" };
    const user = userEvent.setup();
    render(<App />);

    expect(screen.getByText("fan@example.com")).toBeVisible();
    expect(auth.savePublicProfile).toHaveBeenCalledWith({}, "fan-123", "fa…@example.com");
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(auth.signOut).toHaveBeenCalledOnce();
  });
});
