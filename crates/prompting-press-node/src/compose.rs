// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

//! The `Message` napi object.
//!
//! The TS facade owns its own `Composition` class that stores `NapiPrompt` handles and
//! calls `NapiPrompt::render_prompt` directly — no registry needed, no `#[napi] Composition`.
//! [`Message`] is kept as a `#[napi(object)]` because the TS facade imports it as a type from the
//! addon's generated `index.d.ts`.

use napi_derive::napi;

/// One resolved message in a composition's output: a role-tagged rendered string.
///
/// `role` is the prompt definition's role stringified (`"system"` / `"user"` / `"assistant"`);
/// `text` is that prompt rendered with the entry's own validated value. Surfaced as a plain JS
/// object `{ role, text }`; a message is produced by the TS facade's `Composition`, never constructed
/// from JS.
#[derive(Clone, Debug)]
#[napi(object)]
pub struct Message {
    /// The conversational role, taken from the prompt definition's `role`.
    pub role: String,
    /// The rendered body text for this entry. The guard text is never concatenated here.
    pub text: String,
}
