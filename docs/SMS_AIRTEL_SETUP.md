# Airtel IQ SMS — setup guide

Once this is done, every SMS Uniklife sends — sign-in codes (OTP) and
notifications — goes out through Airtel IQ.

India requires every business SMS to be registered on a **DLT** portal (TRAI
rules). Airtel checks each message against that registration. If the text, the
sender ID or the template ID doesn't match, the message is dropped, so most of
this guide is about getting those three things to match.

---

## 1. What you need before you start

### From the DLT portal (for example Airtel DLT, Jio TrueConnect or Vilpower)

| Item | What it looks like | Where it goes in Admin |
|---|---|---|
| **Entity ID / PE ID** (Principal Entity) | 19-digit number, e.g. `1201159xxxxxxxxxxxx` | Provider → *DLT Entity ID (PE ID)* |
| **Header / Sender ID** | 6 letters, e.g. `UNKLFE` | Provider → *Sender ID (DLT header, 6 letters)* |
| **Content template ID**, one per message | 19-digit number | Template → *DLT template ID* |
| **Template category** | Service Implicit / Service Explicit / Transactional / Promotional | Template → *Message type* (or the provider default) |

Register the header under the same entity as the templates, and link each
template to that header.

### From the Airtel IQ dashboard

| Item | Where it goes in Admin |
|---|---|
| API **username** | Provider → *API username* |
| API **password** | Provider → *API password* |
| **Customer ID** | Provider → *Customer ID* |
| API base URL (only if Airtel gave you a different one) | Provider → *Base URL* (default `https://iqsms.airtel.in`) |

---

## 2. Register the OTP template on DLT

Register this text **exactly**, as category **Service Implicit**:

```
Your Uniklife verification code is {#var#}. It is valid for {#var#} minutes. Do not share it with anyone.
```

Write down the template ID that DLT gives you.

---

## 3. Connect Airtel IQ in Admin

1. Go to **Admin → Communications → Providers → Connect provider**.
2. Set **Channel** to *SMS* and **Vendor** to *Airtel IQ*.
3. Fill in the API username, API password, Customer ID, Sender ID and DLT Entity ID.
   Leave Base URL empty unless Airtel gave you another one.
4. **Default message type**: leave it as `SERVICE_IMPLICIT` unless your
   templates are registered under a different category.
5. **Number format**: leave it on *10-digit national*. If Airtel rejects
   numbers (see Troubleshooting), switch it to *With country code*.
6. Turn on **Enabled** and **Default for channel**, then click **Save**.
7. Click **Test connection**. It confirms that every field is filled in and
   lists any that are missing. It doesn't contact Airtel, because Airtel has no
   endpoint that checks credentials without sending a message.

If another SMS provider is set as default, turn its default off, or disable it.

---

## 4. Set up the OTP template

1. Go to **Communications → Templates**, open the SMS template with the key
   `auth.otp.sms`, or create one with that key.
2. Set **SMS text** to the DLT text, with `{{…}}` variables in the same places
   as the `{#var#}` placeholders:

   ```
   Your Uniklife verification code is {{otp}}. It is valid for {{minutes}} minutes. Do not share it with anyone.
   ```

3. **DLT template ID**: paste the ID from step 2.
4. **Message type**: leave it blank to use the provider default, or pick the
   category this template is registered under.
5. Set **Status** to *Active*. Sign-in only uses active templates. Save.

The counter under the text shows the character count and how many SMS it
uses: 160 characters per SMS, or 70 if the text contains any non-English
character or emoji. The OTP text above fits in one SMS.

## 5. Notification templates

Each SMS notification template follows the same pattern:

- Register the exact wording on DLT, with `{#var#}` wherever the value changes
  (a name, a link or an amount).
- In Admin, write the same wording with the matching `{{variable}}` in each of
  those places, and paste the DLT template ID.
- Every SMS template sent through Airtel needs a DLT template ID. Without one,
  the send fails with **"Add the DLT template ID to this SMS template"**.
- Keep each variable's value short. DLT limits each `{#var#}` to about 30
  characters, and a longer value can get the message rejected.

## 6. Send a test SMS

In **Providers → (Airtel IQ) → Send test SMS**:

1. Enter your own mobile number.
2. Leave the template on *auth.otp.sms* to test the OTP with the sample code
   `123456`, or pick another SMS template.
3. Click **Send test SMS**. Admin shows the exact text it sent and Airtel's
   request ID, or the error.

Each click sends one real SMS. Sends are **never retried automatically**:
Airtel has no protection against duplicates, so a retry could deliver the same
SMS twice. Every test is recorded in **Communications → Logs**, with any
number of 4–8 digits masked.

---

## 7. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| "Missing: …" on Test connection | A required field is empty | Fill in the fields it lists |
| "Add the DLT template ID to this SMS template" | Template has no DLT ID | Paste the ID from DLT on the template |
| Airtel error mentioning *template* / *content mismatch* | The text doesn't exactly match DLT (spaces, punctuation, capital letters, a word changed) | Compare the text shown by *Send test SMS* with the DLT registration, character by character |
| Error mentioning *entity* / *PE* | Wrong Entity ID, or the template or header is registered under another entity | Check the Entity ID on DLT |
| Error mentioning *header* / *sender* | Sender ID isn't registered or isn't linked to the template | Link the header to the template on DLT |
| "Airtel IQ rejected the number …" | Airtel expects a different number format | Change **Number format** on the provider and test again |
| HTTP 401 / authentication error | Wrong username or password | Enter them again. The bullets keep the saved value, so type over them |
| "Airtel IQ timed out after 15 s" | Airtel was slow or unreachable | Check your phone and **Logs** before sending again. The SMS may still arrive |
| Airtel accepts the message but it never arrives | Dropped by the operator after the DLT check, often because of a category or message-type mismatch | Make sure the **Message type** matches the category the template is registered under |
