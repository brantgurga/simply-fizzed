// Copyright (C) 2026 Brant Langer Gurganus
// SPDX-License-Identifier: AGPL-3.0-only
// See LICENSE for copying terms.

/* oxlint-disable typescript/no-unsafe-class-instance-assignment -- The rules test SDK intentionally returns Firestore test-context instances rather than constructing the web SDK class directly. */

import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { readFile } from "node:fs/promises";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from "vitest";

const PROJECT_ID = "demo-simply-fizzed";
const SIGNED_IN_FAN_ID = "authenticated-soda-fan";
const OTHER_SIGNED_IN_FAN_ID = "other-authenticated-soda-fan";
const MODERATOR_USER_ID = "moderator-user";
const OPERATOR_USER_ID = "operator-user";
const MUTATION_ONE = "00000000-0000-4000-8000-000000000001";
const MUTATION_TWO = "00000000-0000-4000-8000-000000000002";
const MUTATION_THREE = "00000000-0000-4000-8000-000000000003";
const MUTATION_FOUR = "00000000-0000-4000-8000-000000000004";
const MUTATION_FIVE = "00000000-0000-4000-8000-000000000005";
const MUTATION_SIX = "00000000-0000-4000-8000-000000000006";
const RULES_PATH = new URL("../firestore.rules", import.meta.url);

let testEnvironment: RulesTestEnvironment;

function validLocation(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    name: "Boundary Soda Shop",
    address: {
      street: "1 Main Street",
      city: "Indianapolis",
      state: "Indiana",
      postalCode: "46204",
    },
    geo: { lat: 39.7684, lng: -86.1581 },
    geohash: "dp4dpr",
    createdBy: SIGNED_IN_FAN_ID,
    createdByName: "Rules Test Fan",
    createdAt: serverTimestamp(),
    updatedBy: SIGNED_IN_FAN_ID,
    updatedByName: "Rules Test Fan",
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

const validSoda = {
  name: "Cola",
  brand: "Coca-Cola",
  flavor: "Original",
  aliases: ["Coke"],
};

function validNewSoda(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    name: "Root Beer",
    brand: "Sprecher",
    flavor: "Original",
    initialAvailabilityId: "existing-location$new-soda$draft",
    createdBy: SIGNED_IN_FAN_ID,
    createdByName: "Rules Test Fan",
    createdAt: serverTimestamp(),
    updatedBy: SIGNED_IN_FAN_ID,
    updatedByName: "Rules Test Fan",
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function validAvailability(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    locationId: "existing-location",
    sodaId: "existing-soda",
    form: "can",
    sodaName: validSoda.name,
    sodaBrand: validSoda.brand,
    sodaFlavor: validSoda.flavor,
    canSample: "unknown",
    canPurchase: "unknown",
    createdBy: SIGNED_IN_FAN_ID,
    createdByName: "Rules Test Fan",
    createdAt: serverTimestamp(),
    updatedBy: SIGNED_IN_FAN_ID,
    updatedByName: "Rules Test Fan",
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function canonicalAvailabilityId(availability: Record<string, unknown>): string {
  const locationId =
    typeof availability["locationId"] === "string"
      ? availability["locationId"]
      : "invalid-location";
  const sodaId =
    typeof availability["sodaId"] === "string" ? availability["sodaId"] : "invalid-soda";
  const form = typeof availability["form"] === "string" ? availability["form"] : "invalid-form";
  return `${locationId}$${sodaId}$${form}`;
}

/** Builds a valid verification record with optional shallow overrides for negative rule cases. */
function validVerification(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    locationId: "existing-location",
    verifiedBy: SIGNED_IN_FAN_ID,
    verifiedByName: "Rules Test Fan",
    verifiedAt: Timestamp.fromMillis(1_000),
    ...overrides,
  };
}

function validProfile(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    publicName: "Rules Test Fan",
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function validRating(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    userId: SIGNED_IN_FAN_ID,
    sodaOfferingId: "existing-soda",
    sodaName: validSoda.name,
    sodaBrand: validSoda.brand,
    sodaFlavor: validSoda.flavor,
    rating: null,
    firstRecorded: serverTimestamp(),
    lastRatedAt: null,
    ...overrides,
  };
}

function validReview(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    authorId: SIGNED_IN_FAN_ID,
    authorName: "Rules Test Fan",
    sodaOfferingId: "existing-soda",
    sodaName: validSoda.name,
    sodaBrand: validSoda.brand,
    sodaFlavor: validSoda.flavor,
    markdown: "A **great** cola.",
    contentLength: 13,
    version: 1,
    authoredAt: Timestamp.fromMillis(1_000),
    baseModerationCycle: 0,
    baseApprovedVersion: null,
    mutationId: MUTATION_ONE,
    ...overrides,
  };
}

async function seedAvailabilityReferences(): Promise<void> {
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const database = context.firestore();
    await Promise.all([
      setDoc(doc(database, "locations", "existing-location"), validLocation()),
      setDoc(doc(database, "sodas", "existing-soda"), validSoda),
    ]);
  });
}

async function seedRestriction(userId: string, expiresAt?: unknown): Promise<void> {
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "restrictions", userId), {
      publicReason: "Pause inaccurate community contributions",
      originallyRestrictedBy: MODERATOR_USER_ID,
      originallyRestrictedAt: Timestamp.fromMillis(1_000),
      restrictionLastUpdatedBy: MODERATOR_USER_ID,
      restrictionLastUpdatedAt: Timestamp.fromMillis(1_000),
      ...(expiresAt === undefined ? {} : { expiresAt }),
    });
  });
}

beforeAll(async () => {
  testEnvironment = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: await readFile(RULES_PATH, "utf8") },
  });
});

afterEach(async () => {
  await testEnvironment.clearFirestore();
});

afterAll(async () => {
  await testEnvironment.cleanup();
});

describe("public reads", () => {
  it.each(["locations", "sodas", "availability", "verifications"])(
    "allows reads from %s",
    async (collectionName) => {
      const database = testEnvironment.unauthenticatedContext().firestore();

      await assertSucceeds(getDoc(doc(database, collectionName, "public-document")));
      await assertSucceeds(getDocs(collection(database, collectionName)));
    },
  );
});

describe("location creation", () => {
  it("denies unauthenticated creation even with claimed attribution", async () => {
    const database = testEnvironment.unauthenticatedContext().firestore();

    await assertFails(setDoc(doc(database, "locations", "claimed-user"), validLocation()));
  });

  it("allows authenticated creation with matching attribution and a server timestamp", async () => {
    const database = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();

    await assertSucceeds(setDoc(doc(database, "locations", "valid"), validLocation()));
  });

  it("allows an empty sentinel when no friendly name is available", async () => {
    const database = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();
    const location = validLocation({ createdByName: "", updatedByName: "" });

    await assertSucceeds(setDoc(doc(database, "locations", "unknown-friendly-name"), location));
  });

  it("allows representative maximum string and coordinate boundaries", async () => {
    const database = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();
    const boundaryLocation = validLocation({
      name: "N".repeat(200),
      address: {
        street: "S".repeat(200),
        city: "C".repeat(100),
        state: "T".repeat(100),
        postalCode: "P".repeat(20),
      },
      geo: { lat: 90, lng: -180 },
      geohash: "G".repeat(20),
      createdByName: "C".repeat(320),
      updatedByName: "C".repeat(320),
    });

    await assertSucceeds(setDoc(doc(database, "locations", "boundaries"), boundaryLocation));
  });

  it.each([
    ["forged creator attribution", { createdBy: "another-user" }],
    ["forged updater attribution", { updatedBy: "another-user" }],
    ["missing creator name", { createdByName: undefined }],
    ["missing updater name", { updatedByName: undefined }],
    ["mismatched updater name", { updatedByName: "Another Fan" }],
    ["missing creation timestamp", { createdAt: undefined }],
    ["client-generated creation timestamp", { createdAt: Timestamp.fromMillis(0) }],
    ["missing update timestamp", { updatedAt: undefined }],
    ["client-generated update timestamp", { updatedAt: Timestamp.fromMillis(0) }],
  ])("denies %s", async (_description, overrides) => {
    const database = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();
    const location = validLocation(overrides);
    if (location["createdByName"] === undefined) delete location["createdByName"];
    if (location["updatedByName"] === undefined) delete location["updatedByName"];
    if (location["createdAt"] === undefined) delete location["createdAt"];
    if (location["updatedAt"] === undefined) delete location["updatedAt"];

    await assertFails(setDoc(doc(database, "locations", "invalid-attribution"), location));
  });

  it.each([
    ["missing required field", { geohash: undefined }],
    ["unexpected field", { moderationStatus: "approved" }],
    ["incorrect field type", { name: 42 }],
    ["blank string", { name: "   \t" }],
    ["oversized string", { name: "N".repeat(201) }],
    ["blank attribution names", { createdByName: "   \t", updatedByName: "   \t" }],
    [
      "oversized attribution names",
      { createdByName: "C".repeat(321), updatedByName: "C".repeat(321) },
    ],
    ["address missing a field", { address: { street: "1 Main", city: "Indy", state: "IN" } }],
    [
      "address with an unexpected field",
      {
        address: {
          street: "1 Main",
          city: "Indy",
          state: "IN",
          postalCode: "46204",
          country: "US",
        },
      },
    ],
    ["out-of-range latitude", { geo: { lat: 90.0001, lng: 0 } }],
    ["out-of-range longitude", { geo: { lat: 0, lng: -180.0001 } }],
  ])("rejects %s", async (_description, overrides) => {
    const database = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();
    const location = validLocation(overrides);
    if (location["geohash"] === undefined) delete location["geohash"];

    await assertFails(setDoc(doc(database, "locations", "invalid-shape"), location));
  });
});

describe("immutable locations", () => {
  it.each(["update", "delete"])("denies %s by the original creator", async (operation) => {
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "locations", "existing"), validLocation());
    });
    const reference = doc(
      testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore(),
      "locations",
      "existing",
    );

    const request =
      operation === "update" ? updateDoc(reference, { name: "Changed" }) : deleteDoc(reference);
    await assertFails(request);
  });
});

describe("availability creation", () => {
  beforeEach(seedAvailabilityReferences);

  it("allows an authenticated exact, attributed record with independent details", async () => {
    const database = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();

    await assertSucceeds(
      setDoc(
        doc(database, "availability", "existing-location$existing-soda$can"),
        validAvailability(),
      ),
    );
  });

  it("accepts the client action time used by offline-capable writes", async () => {
    const database = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();
    const actionTime = Timestamp.fromMillis(1_000);

    await assertSucceeds(
      setDoc(
        doc(database, "availability", "existing-location$existing-soda$can"),
        validAvailability({ createdAt: actionTime, updatedAt: actionTime }),
      ),
    );
  });

  it("allows a new soda and its first availability in one atomic write", async () => {
    const database = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();
    const batch = writeBatch(database);
    batch.set(doc(database, "sodas", "new-soda"), validNewSoda());
    batch.set(
      doc(database, "availability", "existing-location$new-soda$draft"),
      validAvailability({
        sodaId: "new-soda",
        form: "draft",
        sodaName: "Root Beer",
        sodaBrand: "Sprecher",
      }),
    );

    await assertSucceeds(batch.commit());
  });

  it("denies unauthenticated creation", async () => {
    const database = testEnvironment.unauthenticatedContext().firestore();

    await assertFails(
      setDoc(
        doc(database, "availability", "existing-location$existing-soda$can"),
        validAvailability(),
      ),
    );
  });

  it("denies a duplicate tuple under a non-canonical document ID", async () => {
    const database = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();

    await assertFails(setDoc(doc(database, "availability", "duplicate-copy"), validAvailability()));
  });

  it("denies referenced IDs containing the reserved separator", async () => {
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "locations", "location$one"), validLocation());
    });
    const database = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();

    await assertFails(
      setDoc(
        doc(database, "availability", "location$one$existing-soda$can"),
        validAvailability({ locationId: "location$one" }),
      ),
    );
  });

  it.each([
    ["an unsupported form", { form: "case" }],
    ["an incorrect field type", { locationId: 42 }],
    ["forged creator attribution", { createdBy: "another-user" }],
    ["forged updater attribution", { updatedBy: "another-user" }],
    ["mismatched attribution names", { updatedByName: "Another Fan" }],
    ["a blank attribution name", { createdByName: "   \t" }],
    ["an invalid sample value", { canSample: "sometimes" }],
    ["a missing purchase value", { canPurchase: undefined }],
    [
      "a far-future action time",
      {
        createdAt: Timestamp.fromDate(new Date("9999-01-01T00:00:00Z")),
        updatedAt: Timestamp.fromDate(new Date("9999-01-01T00:00:00Z")),
      },
    ],
    ["a missing timestamp", { updatedAt: undefined }],
    ["an unexpected field", { notes: "sale" }],
    ["a mismatched soda name", { sodaName: "Diet Cola" }],
    ["a mismatched soda brand", { sodaBrand: "Other" }],
    ["a mismatched soda flavor", { sodaFlavor: "Cherry" }],
    ["a missing location", { locationId: "missing-location" }],
    ["a missing soda", { sodaId: "missing-soda" }],
  ])("denies %s", async (_description, overrides) => {
    const database = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();
    const availability = validAvailability(overrides);
    for (const [key, value] of Object.entries(availability)) {
      if (value === undefined) delete availability[key];
    }

    await assertFails(
      setDoc(doc(database, "availability", canonicalAvailabilityId(availability)), availability),
    );
  });

  it.each(["update", "delete"])("denies %s", async (operation) => {
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "availability", "existing"), validAvailability());
    });
    const reference = doc(
      testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore(),
      "availability",
      "existing",
    );
    const request =
      operation === "update" ? updateDoc(reference, { form: "bottle" }) : deleteDoc(reference);

    await assertFails(request);
  });
});

describe("availability detail updates", () => {
  beforeEach(async () => {
    await seedAvailabilityReferences();
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      const timestamp = Timestamp.fromMillis(1_000);
      await setDoc(
        doc(context.firestore(), "availability", "existing-location$existing-soda$can"),
        validAvailability({ createdAt: timestamp, updatedAt: timestamp }),
      );
    });
  });

  it("allows independent attributed detail updates with a meaningful action time", async () => {
    const database = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();

    await assertSucceeds(
      updateDoc(doc(database, "availability", "existing-location$existing-soda$can"), {
        canSample: "yes",
        canPurchase: "no",
        updatedBy: SIGNED_IN_FAN_ID,
        updatedByName: "Rules Test Fan",
        updatedAt: Timestamp.fromMillis(2_000),
      }),
    );
  });

  it("rejects stale, forged, and immutable-field updates", async () => {
    const database = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();
    const reference = doc(database, "availability", "existing-location$existing-soda$can");

    await assertFails(updateDoc(reference, { updatedAt: Timestamp.fromMillis(500) }));
    await assertFails(
      updateDoc(reference, {
        canSample: "yes",
        updatedBy: SIGNED_IN_FAN_ID,
        updatedByName: "Rules Test Fan",
        updatedAt: Timestamp.fromMillis(1_000),
      }),
    );
    await assertFails(
      updateDoc(reference, {
        updatedAt: Timestamp.fromDate(new Date("9999-01-01T00:00:00Z")),
      }),
    );
    await assertFails(
      updateDoc(reference, {
        canSample: "yes",
        canPurchase: "no",
        updatedBy: "another-user",
        updatedByName: "Other",
        updatedAt: Timestamp.fromMillis(2_000),
      }),
    );
    await assertFails(updateDoc(reference, { sodaId: "another-soda" }));
  });

  it("allows legacy availability to gain details and update attribution", async () => {
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "availability", "legacy"), {
        locationId: "existing-location",
        sodaId: "existing-soda",
        form: "can",
        sodaName: validSoda.name,
        sodaBrand: validSoda.brand,
        sodaFlavor: validSoda.flavor,
        canSample: "no",
        canPurchase: "yes",
      });
    });
    const database = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();

    await assertSucceeds(
      updateDoc(doc(database, "availability", "legacy"), {
        canSample: "unknown",
        canPurchase: "no",
        updatedBy: SIGNED_IN_FAN_ID,
        updatedByName: "of…@example.com",
        updatedAt: Timestamp.fromMillis(2_000),
      }),
    );
  });
});

describe("availability verification", () => {
  beforeEach(seedAvailabilityReferences);

  it("allows public history reads and authenticated append-only events", async () => {
    const database = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();
    await assertSucceeds(
      setDoc(doc(database, "verifications", "verification-one"), validVerification()),
    );

    const publicDatabase = testEnvironment.unauthenticatedContext().firestore();
    await assertSucceeds(getDocs(collection(publicDatabase, "verifications")));
  });

  it("accepts action times independent of synchronization time and equal times", async () => {
    const database = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();
    const actionTime = Timestamp.fromMillis(1_000);

    await assertSucceeds(
      setDoc(
        doc(database, "verifications", "offline-one"),
        validVerification({ verifiedAt: actionTime }),
      ),
    );
    await assertSucceeds(
      setDoc(
        doc(database, "verifications", "offline-two"),
        validVerification({ verifiedAt: actionTime }),
      ),
    );
  });

  it("rejects unauthenticated, forged, missing-location, and mutable events", async () => {
    const unauthenticated = testEnvironment.unauthenticatedContext().firestore();
    await assertFails(
      setDoc(doc(unauthenticated, "verifications", "anonymous"), validVerification()),
    );

    const database = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();
    await assertFails(
      setDoc(
        doc(database, "verifications", "forged"),
        validVerification({ verifiedBy: "another-user" }),
      ),
    );
    await assertFails(
      setDoc(
        doc(database, "verifications", "missing-location"),
        validVerification({ locationId: "missing" }),
      ),
    );
    await assertFails(
      setDoc(
        doc(database, "verifications", "far-future"),
        validVerification({
          verifiedAt: Timestamp.fromDate(new Date("9999-01-01T00:00:00Z")),
        }),
      ),
    );
    await assertSucceeds(setDoc(doc(database, "verifications", "immutable"), validVerification()));
    await assertFails(
      updateDoc(doc(database, "verifications", "immutable"), {
        verifiedAt: Timestamp.fromMillis(2_000),
      }),
    );
  });
});

describe("soda creation and immutability", () => {
  it("denies standalone creation without its initial availability", async () => {
    const database = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();

    await assertFails(setDoc(doc(database, "sodas", "new-soda"), validNewSoda()));
  });

  it("denies unauthenticated or malformed creation", async () => {
    const unauthenticated = testEnvironment.unauthenticatedContext().firestore();
    const authenticated = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();

    await assertFails(setDoc(doc(unauthenticated, "sodas", "unauthenticated"), validNewSoda()));
    await assertFails(
      setDoc(doc(authenticated, "sodas", "malformed"), validNewSoda({ brand: " " })),
    );
    await assertFails(setDoc(doc(authenticated, "sodas", "invalid$id"), validNewSoda()));
  });

  it.each(["update", "delete"])("denies %s", async (operation) => {
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "sodas", "existing"), validSoda);
    });
    const reference = doc(
      testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore(),
      "sodas",
      "existing",
    );
    const request =
      operation === "update" ? updateDoc(reference, { flavor: "Cherry" }) : deleteDoc(reference);

    await assertFails(request);
  });
});

describe("public profiles and rating inventories", () => {
  beforeEach(async () => {
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      const database = context.firestore();
      await Promise.all([
        setDoc(doc(database, "sodas", "existing-soda"), validSoda),
        setDoc(doc(database, "sodas", "validation-soda"), validSoda),
        setDoc(doc(database, "profiles", SIGNED_IN_FAN_ID), {
          publicName: "Rules Test Fan",
          updatedAt: Timestamp.now(),
        }),
        setDoc(doc(database, "profiles", SIGNED_IN_FAN_ID, "ratings", "existing-soda"), {
          ...validRating(),
          firstRecorded: Timestamp.now(),
        }),
      ]);
    });
  });

  it("allows unauthenticated profile and inventory reads without enumerating profiles", async () => {
    const database = testEnvironment.unauthenticatedContext().firestore();

    await assertSucceeds(getDoc(doc(database, "profiles", SIGNED_IN_FAN_ID)));
    await assertSucceeds(getDocs(collection(database, "profiles", SIGNED_IN_FAN_ID, "ratings")));
    await assertSucceeds(getDocs(collectionGroup(database, "ratings")));
    await assertFails(getDocs(collection(database, "profiles")));
  });

  it("requires trusted functions for profile and audit writes", async () => {
    const database = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();

    await assertFails(setDoc(doc(database, "profiles", SIGNED_IN_FAN_ID), validProfile()));
    await assertFails(
      updateDoc(
        doc(database, "profiles", SIGNED_IN_FAN_ID),
        validProfile({ publicName: "Updated Fan" }),
      ),
    );
    await assertFails(getDocs(collection(database, "userAudit", SIGNED_IN_FAN_ID, "events")));
    await assertFails(setDoc(doc(database, "userAudit", SIGNED_IN_FAN_ID, "events", "forged"), {}));
  });

  it("allows unrated and rated record creation", async () => {
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "sodas", "new-unrated"), validSoda);
      await setDoc(doc(context.firestore(), "sodas", "new-rated"), validSoda);
    });
    const database = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();

    await assertSucceeds(
      setDoc(
        doc(database, "profiles", SIGNED_IN_FAN_ID, "ratings", "new-unrated"),
        validRating({ sodaOfferingId: "new-unrated" }),
      ),
    );
    await assertSucceeds(
      setDoc(
        doc(database, "profiles", SIGNED_IN_FAN_ID, "ratings", "new-rated"),
        validRating({
          sodaOfferingId: "new-rated",
          rating: 4.5,
          lastRatedAt: serverTimestamp(),
        }),
      ),
    );
  });

  it("allows rating, clearing, and deleting an owned rating record", async () => {
    const database = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();
    const reference = doc(database, "profiles", SIGNED_IN_FAN_ID, "ratings", "existing-soda");

    await assertSucceeds(updateDoc(reference, { rating: 4.5, lastRatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(reference, { rating: null, lastRatedAt: null }));
    await assertFails(updateDoc(reference, { firstRecorded: serverTimestamp() }));
    await assertFails(updateDoc(reference, { sodaName: "Renamed" }));
    await assertSucceeds(deleteDoc(reference));
  });

  it.each([
    ["an out-of-range rating", { rating: 6, lastRatedAt: serverTimestamp() }],
    ["a rating without its timestamp", { rating: 3, lastRatedAt: null }],
    ["a forged user", { userId: "another-user" }],
    ["a mismatched soda name", { sodaName: "Other" }],
    ["a client first-recorded timestamp", { firstRecorded: Timestamp.fromMillis(0) }],
    ["an unexpected field", { review: "Great" }],
  ])("denies %s", async (_description, overrides) => {
    const database = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();

    await assertFails(
      setDoc(
        doc(database, "profiles", SIGNED_IN_FAN_ID, "ratings", "validation-soda"),
        validRating({ sodaOfferingId: "validation-soda", ...overrides }),
      ),
    );
  });

  it("denies profile and rating writes by another user", async () => {
    const database = testEnvironment.authenticatedContext("another-user").firestore();

    await assertFails(setDoc(doc(database, "profiles", SIGNED_IN_FAN_ID), validProfile()));
    await assertFails(
      setDoc(
        doc(database, "profiles", SIGNED_IN_FAN_ID, "ratings", "existing-soda"),
        validRating(),
      ),
    );
    await assertFails(
      deleteDoc(doc(database, "profiles", SIGNED_IN_FAN_ID, "ratings", "existing-soda")),
    );
  });
});

describe("textual review privacy and author writes", () => {
  beforeEach(async () => {
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      const database = context.firestore();
      await Promise.all([
        setDoc(doc(database, "sodas", "existing-soda"), validSoda),
        setDoc(doc(database, "profiles", SIGNED_IN_FAN_ID), validProfile()),
        setDoc(
          doc(database, "profiles", SIGNED_IN_FAN_ID, "ratings", "existing-soda"),
          validRating({
            rating: 4,
            lastRatedAt: Timestamp.fromMillis(1_000),
            firstRecorded: Timestamp.fromMillis(1_000),
          }),
        ),
      ]);
    });
  });

  it("allows an offline-capable author review but denies anonymous current-text reads", async () => {
    const database = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();
    const reference = doc(database, "profiles", SIGNED_IN_FAN_ID, "reviews", "existing-soda");
    await assertSucceeds(setDoc(reference, validReview()));
    await assertSucceeds(getDoc(reference));

    const anonymous = testEnvironment.unauthenticatedContext().firestore();
    await assertFails(
      getDoc(doc(anonymous, "profiles", SIGNED_IN_FAN_ID, "reviews", "existing-soda")),
    );
    await assertFails(getDocs(collection(anonymous, "profiles", SIGNED_IN_FAN_ID, "reviews")));
  });

  it("requires safe UUID mutation identities", async () => {
    const database = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();
    await assertFails(
      setDoc(
        doc(database, "profiles", SIGNED_IN_FAN_ID, "reviews", "existing-soda"),
        validReview({ mutationId: "../replayed/revision" }),
      ),
    );
    await assertFails(
      setDoc(
        doc(database, "profiles", SIGNED_IN_FAN_ID, "reviews", "existing-soda"),
        validReview({ mutationId: "not-a-uuid" }),
      ),
    );
  });

  it("requires a point rating and validates physical and claimed logical limits", async () => {
    const database = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();
    await assertFails(
      setDoc(
        doc(database, "profiles", SIGNED_IN_FAN_ID, "reviews", "oversized"),
        validReview({
          sodaOfferingId: "oversized",
          markdown: "x".repeat(3_001),
          contentLength: 2_000,
        }),
      ),
    );
    await assertFails(
      setDoc(
        doc(database, "profiles", SIGNED_IN_FAN_ID, "reviews", "existing-soda"),
        validReview({ contentLength: 2_001 }),
      ),
    );
    await assertFails(
      setDoc(
        doc(database, "profiles", SIGNED_IN_FAN_ID, "reviews", "existing-soda"),
        validReview({ markdown: null, contentLength: 0 }),
      ),
    );
  });

  it("allows revisions and clearing but protects server moderation fields", async () => {
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), "profiles", SIGNED_IN_FAN_ID, "reviews", "existing-soda"),
        {
          ...validReview(),
          moderationStatus: "hidden",
          moderationCycle: 2,
          moderationSecuritySafety: true,
          approvedVersion: null,
          hiddenReason: "Please revise",
        },
      );
    });
    const reference = doc(
      testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore(),
      "profiles",
      SIGNED_IN_FAN_ID,
      "reviews",
      "existing-soda",
    );
    await assertSucceeds(
      updateDoc(reference, {
        markdown: "A revised opinion.",
        contentLength: 18,
        version: 2,
        authoredAt: Timestamp.fromMillis(2_000),
        baseModerationCycle: 2,
        baseApprovedVersion: null,
        mutationId: MUTATION_TWO,
      }),
    );
    await assertFails(updateDoc(reference, { moderationStatus: "visible" }));
    await assertFails(updateDoc(reference, { moderationSecuritySafety: false }));
    await assertFails(
      updateDoc(reference, {
        markdown: "A second revision.",
        contentLength: 18,
        version: 3,
        authoredAt: Timestamp.fromMillis(3_000),
        baseModerationCycle: 2,
        baseApprovedVersion: null,
        mutationId: MUTATION_TWO,
      }),
    );
    await assertSucceeds(
      updateDoc(reference, {
        markdown: null,
        contentLength: 0,
        version: 3,
        authoredAt: Timestamp.fromMillis(3_000),
        baseModerationCycle: 2,
        baseApprovedVersion: null,
        mutationId: MUTATION_THREE,
      }),
    );
  });

  it("requires rating and review clearing to be atomic", async () => {
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), "profiles", SIGNED_IN_FAN_ID, "reviews", "existing-soda"),
        {
          ...validReview(),
          moderationStatus: "visible",
          moderationCycle: 0,
        },
      );
    });
    const database = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();
    const rating = doc(database, "profiles", SIGNED_IN_FAN_ID, "ratings", "existing-soda");
    const review = doc(database, "profiles", SIGNED_IN_FAN_ID, "reviews", "existing-soda");
    await assertFails(updateDoc(rating, { rating: null, lastRatedAt: null }));

    const batch = writeBatch(database);
    batch.update(rating, { rating: null, lastRatedAt: null });
    batch.update(review, {
      markdown: null,
      contentLength: 0,
      version: 2,
      authoredAt: Timestamp.fromMillis(2_000),
      baseModerationCycle: 0,
      baseApprovedVersion: null,
      mutationId: MUTATION_FOUR,
    });
    await assertSucceeds(batch.commit());
  });

  it("blocks restricted revisions while still allowing authors to clear current text", async () => {
    await seedRestriction(SIGNED_IN_FAN_ID);
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), "profiles", SIGNED_IN_FAN_ID, "reviews", "existing-soda"),
        {
          ...validReview(),
          moderationStatus: "hidden",
          moderationCycle: 1,
        },
      );
    });
    const reference = doc(
      testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore(),
      "profiles",
      SIGNED_IN_FAN_ID,
      "reviews",
      "existing-soda",
    );
    await assertFails(
      updateDoc(reference, {
        markdown: "A restricted revision.",
        contentLength: 22,
        version: 2,
        authoredAt: Timestamp.fromMillis(2_000),
        baseModerationCycle: 1,
        baseApprovedVersion: null,
        mutationId: MUTATION_FIVE,
      }),
    );
    await assertSucceeds(
      updateDoc(reference, {
        markdown: null,
        contentLength: 0,
        version: 2,
        authoredAt: Timestamp.fromMillis(2_000),
        baseModerationCycle: 1,
        baseApprovedVersion: null,
        mutationId: MUTATION_SIX,
      }),
    );
  });

  it("exposes only trusted public projections and keeps moderation audit private", async () => {
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      const database = context.firestore();
      await setDoc(doc(database, "publishedReviews", "public-review"), {
        markdown: "Public text",
      });
      await setDoc(doc(database, "reviewAudit", "review", "reports", "report"), {
        reporterId: "private-reporter",
      });
    });
    const anonymous = testEnvironment.unauthenticatedContext().firestore();
    await assertSucceeds(getDocs(collection(anonymous, "publishedReviews")));
    await assertFails(getDocs(collection(anonymous, "reviewAudit", "review", "reports")));
  });
});

describe("restrictions and authorization-document privacy", () => {
  it("denies every community write while restricted despite client claim assertions", async () => {
    await seedAvailabilityReferences();
    await seedRestriction(SIGNED_IN_FAN_ID);
    const database = testEnvironment
      .authenticatedContext(SIGNED_IN_FAN_ID, {
        moderator: true,
        operator: true,
        restricted: false,
      })
      .firestore();

    await assertFails(setDoc(doc(database, "locations", "restricted-location"), validLocation()));
    await assertFails(
      setDoc(
        doc(database, "availability", "existing-location$existing-soda$can"),
        validAvailability(),
      ),
    );
    await assertFails(
      setDoc(doc(database, "verifications", "restricted-verification"), validVerification()),
    );
    const batch = writeBatch(database);
    batch.set(
      doc(database, "sodas", "restricted-soda"),
      validNewSoda({ initialAvailabilityId: "existing-location$restricted-soda$draft" }),
    );
    batch.set(
      doc(database, "availability", "existing-location$restricted-soda$draft"),
      validAvailability({
        sodaId: "restricted-soda",
        form: "draft",
        sodaName: "Root Beer",
        sodaBrand: "Sprecher",
      }),
    );
    await assertFails(batch.commit());
  });

  it("keeps ratings available while requiring trusted profile writes when restricted", async () => {
    await seedAvailabilityReferences();
    await seedRestriction(SIGNED_IN_FAN_ID);
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "profiles", SIGNED_IN_FAN_ID), validProfile());
    });
    const database = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();

    await assertFails(setDoc(doc(database, "profiles", SIGNED_IN_FAN_ID), validProfile()));
    await assertSucceeds(
      setDoc(
        doc(database, "profiles", SIGNED_IN_FAN_ID, "ratings", "existing-soda"),
        validRating(),
      ),
    );
  });

  it("enforces no-expiration and future restrictions but ignores stale expired metadata", async () => {
    await seedRestriction(SIGNED_IN_FAN_ID, Timestamp.fromMillis(Date.now() + 60_000));
    let database = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();
    await assertFails(setDoc(doc(database, "locations", "future-restricted"), validLocation()));

    await testEnvironment.clearFirestore();
    await seedRestriction(SIGNED_IN_FAN_ID, Timestamp.fromMillis(Date.now() - 60_000));
    database = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();
    await assertSucceeds(
      setDoc(doc(database, "locations", "expired-restriction"), validLocation()),
    );
  });

  it("fails closed when persisted expiration metadata is malformed", async () => {
    await seedRestriction(SIGNED_IN_FAN_ID, "not-a-timestamp");
    const database = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();

    await assertFails(setDoc(doc(database, "locations", "malformed-expiration"), validLocation()));
  });

  it("allows only the affected user to get the public restriction document", async () => {
    await seedRestriction(SIGNED_IN_FAN_ID);
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "userModeration", SIGNED_IN_FAN_ID), {
        internalReason: "Private moderator context",
        moderatorGrantedBy: OPERATOR_USER_ID,
      });
    });
    const ownDatabase = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();
    const otherDatabase = testEnvironment.authenticatedContext(OTHER_SIGNED_IN_FAN_ID).firestore();
    const publicDatabase = testEnvironment.unauthenticatedContext().firestore();

    await assertSucceeds(getDoc(doc(ownDatabase, "restrictions", SIGNED_IN_FAN_ID)));
    await assertFails(getDoc(doc(otherDatabase, "restrictions", SIGNED_IN_FAN_ID)));
    await assertFails(getDoc(doc(publicDatabase, "restrictions", SIGNED_IN_FAN_ID)));
    await assertFails(getDocs(collection(ownDatabase, "restrictions")));
    await assertFails(getDoc(doc(ownDatabase, "userModeration", SIGNED_IN_FAN_ID)));
    await assertFails(
      updateDoc(doc(ownDatabase, "restrictions", SIGNED_IN_FAN_ID), {
        publicReason: "Removed",
      }),
    );
  });
});

describe("protected unmatched paths", () => {
  it.each(["private/document", "locations/location/private/document"])(
    "denies reads and writes to unmatched path %s",
    async (path) => {
      const database = testEnvironment.authenticatedContext(SIGNED_IN_FAN_ID).firestore();
      const reference = doc(database, path);

      await assertFails(getDoc(reference));
      await assertFails(setDoc(reference, { value: true }));
    },
  );
});
