/**
 * Every product analytics event Abar sends, with its properties. Adding an event means adding
 * it here and to docs/ANALYTICS.md in the same pull request. Never put names, phone numbers,
 * emails or free text that a person typed into event properties.
 */
export interface AnalyticsEvents {
  /** The dev component gallery switched theme (W0 smoke test for the pipeline). */
  dev_gallery_theme_changed: { theme: string };
  /** The restaurant pre-sign-up form was opened by the person ("I'm interested"). */
  lead_form_opened: Record<string, never>;
  /** The person first typed or ticked something in the form. Once per page load. */
  lead_form_started: Record<string, never>;
  /** The person sent the form (with JavaScript; without it, nothing is tracked). */
  lead_form_submitted: Record<string, never>;
  /**
   * What sending the form gave. `fields`: the names of the fields to fix (never what was in
   * them), only for `invalid`.
   */
  lead_form_result: {
    outcome: 'success' | 'invalid' | 'rate_limited' | 'error' | 'offline';
    fields?: string[];
  };
  /** A restaurant's page opened on the web. `restaurant` is its slug. Same as in the app. */
  restaurant_viewed: { restaurant: string; has_table: boolean };
  /** A dish went into the diner's order, from the menu or the dish sheet. Same as in the app. */
  item_added: { restaurant: string; quantity: number; has_options: boolean };
  /** "Ask about the menu" opened the chat (A4). `restaurant` is its slug. */
  menu_chat_opened: { restaurant: string };
  /**
   * A question was sent. `from`: a suggested one or typed; `number`: which question of the
   * conversation. Never the question, nor the diets or allergies in it.
   */
  menu_chat_asked: { restaurant: string; from: 'suggestion' | 'typed'; number: number };
  /**
   * What came back. `outcome`: `answered`, `ask_server`, `off_topic`, `refused`, or why there was
   * no answer (`unavailable`, `daily_limit`, `too_many_questions`, `session_full`, `signed_out`);
   * `dishes`: how many were shown.
   */
  menu_chat_answered: { restaurant: string; outcome: string; dishes: number };
  /** The screen to show a server was opened from an answer. Never what is on it. */
  menu_chat_shown_to_staff: { restaurant: string };
  /**
   * An order went through (A6). `lines`: how many lines; `items`: how many dishes in all; `table`:
   * from the QR code, typed by the diner, or none. Never the notes themselves.
   */
  order_placed: {
    restaurant: string;
    lines: number;
    items: number;
    table: 'qr' | 'typed' | 'none';
    has_notes: boolean;
  };
  /**
   * "Place order" did not go through. `error`: `issues` (the diner has something to fix), or the
   * failure's code; `issues`: the fixed codes `place_order` gave, never what was typed.
   */
  order_failed: { restaurant: string; error: string; issues: string[] };
  /**
   * The order page opened (A7). `status`: the order's status; `fresh`: right after placing it;
   * `gift` and `points`: what it says about the welcome gift (`OrderGiftState`) and the order's
   * points (`OrderPointsState`), or `none`.
   */
  order_viewed: {
    restaurant: string;
    status: string;
    fresh: boolean;
    gift: string;
    points: string;
  };
  /**
   * What an order gives was claimed: signing up for it, or one tap. `gift` and `points` as in
   * `order_viewed`, so `gift: none` also stands for a number that had the gift before.
   */
  order_perks_claimed: { restaurant: string; gift: string; points: string };
  /** Somebody deleted their account on `/delete-account`. */
  account_deleted: Record<string, never>;
  /** A device became the restaurant's Orders screen (D1). `restaurant` is its slug. */
  orders_screen_paired: { restaurant: string };
  /** "Sign out this screen" on the Orders screen: the device is no longer the screen. */
  orders_screen_left: { restaurant: string };
  /**
   * Staff moved an order on the Orders screen. `to`: its new status; `reason`: for a
   * cancellation, which offered reason (`soldOut`, `closing`, `guestLeft`, `duplicate`) or
   * `other`, never the words typed.
   */
  order_status_changed: { restaurant: string; to: string; reason?: string };
  /** Staff ticked a guest's part of a group's bill, or took the tick back. Never who or how much. */
  group_paid: { restaurant: string; paid: boolean };
  /** Staff closed a group on the Orders screen. `paid`: everyone was ticked. */
  group_closed: { restaurant: string; paid: boolean };
  /** A staff member unlocked the redeem screen with their PIN (D1). Never who. */
  redeem_unlocked: { restaurant: string };
  /**
   * A guest's code was looked up (D1). `result`: `valid`, or why not (`not_found`, `expired`,
   * `already_redeemed`, `void`, `not_valid_now`, `rate_limited`, `locked`, `signed_out`,
   * `unavailable`, `invalid`). Never the code.
   */
  reward_checked: { restaurant: string; method: 'typed' | 'scanned'; result: string };
  /** A reward was redeemed (D3). */
  reward_redeemed: { restaurant: string };
  /**
   * A guest's account code was looked up to give them points. `result`: `found`, or why not
   * (`not_found`, `rate_limited`, `locked`, `signed_out`, `unavailable`, `invalid`). Never the
   * code, the guest or the bill.
   */
  guest_scanned: { restaurant: string; method: 'typed' | 'scanned'; result: string };
  /** Staff gave a guest points for a bill. Never the amount. */
  points_given: { restaurant: string };
  /** They took them back. */
  points_undone: { restaurant: string };
  /** An owner or manager gave someone new a PIN on the Staff page (C6). Never who. */
  staff_added: { restaurant: string };
  /** They gave someone a new PIN, or brought a person back with one. */
  staff_pin_set: { restaurant: string };
  /** They stopped someone's PIN. */
  staff_removed: { restaurant: string };
  /**
   * An owner or manager added a reward for points on the Rewards page (C5), changed one, stopped
   * offering it or offered it again. Its price, never its name.
   */
  points_reward_added: { restaurant: string; points_price: number };
  points_reward_changed: { restaurant: string; points_price: number };
  points_reward_stopped: { restaurant: string; points_price: number };
  points_reward_offered: { restaurant: string; points_price: number };
  /** The birthday gift was set or changed, or stopped (C5). Never what it is. */
  birthday_gift_saved: { restaurant: string };
  birthday_gift_stopped: { restaurant: string };
  /** The same for the gift that brings guests back. */
  winback_gift_saved: { restaurant: string };
  winback_gift_stopped: { restaurant: string };
  /** A restaurant's reminders of rewards were switched on or off. */
  reminders_switched: { restaurant: string; on: boolean };
  /** A new restaurant was made in the setup pages (C1). Its name stays out of here. */
  restaurant_created: Record<string, never>;
  /** "Continue" saved a step of the setup pages. */
  setup_step_saved: { step: 'basics' | 'brand' | 'offer' };
  /** A logo was stored. `has_color`: a brand color was found in it. */
  setup_logo_uploaded: { has_color: boolean };
  /** A menu was opened to edit (C2). `kind`: a new one, or a first change to a live one. */
  menu_draft_opened: { restaurant: string; kind: 'new' | 'live' };
  /**
   * A dish was saved in the editor. `added`: it is a new one; `photo`: it has a photo. Never its
   * name or price.
   */
  menu_dish_saved: { restaurant: string; added: boolean; photo: boolean };
  /** A menu was published. `first`: it was never live before; `dishes`: how many are on it. */
  menu_published: { restaurant: string; first: boolean; dishes: number };
  /**
   * An owner sent the files of a menu to be read (C2). `kind`: PDFs, photos, spreadsheets or some of
   * each. Never a file's name.
   */
  menu_import_started: {
    restaurant: string;
    files: number;
    kind: 'pdf' | 'photo' | 'sheet' | 'mixed';
  };
  /** The owner's page saw that it was read. `to_check`: dishes the reader was not sure of. */
  menu_import_finished: { restaurant: string; menus: number; dishes: number; to_check: number };
  /** The owner's page saw that it could not be read. `reason`: one of `MENU_IMPORT_ERRORS`. */
  menu_import_failed: { restaurant: string; reason: string };
  /** "Skip for now" on the welcome gift: the restaurant opens without one. */
  setup_gift_skipped: { restaurant: string };
  /** "Open now" let guests in. Which parts that can wait were there. */
  restaurant_opened: { restaurant: string; gift: boolean; tables: number; counter: boolean };
  /** An owner went to do what the dashboard's home page (C3) says is next. `step`: which thing. */
  next_step_opened: { restaurant: string; step: string };
  /** An owner or manager set how guests order (C10): through Abar, or with a link elsewhere. */
  ordering_changed: { restaurant: string; takes_orders: boolean };
  /** "Our whole menu is halal" went on or off. Never who certified it. */
  halal_changed: { restaurant: string; on: boolean };
  /** The restaurant closed for a while, and opened again (C10). */
  restaurant_paused: { restaurant: string };
  restaurant_resumed: { restaurant: string };
  /** An Orders screen was signed out from the settings page. Never its name. */
  screen_signed_out: { restaurant: string };
  /** An owner deleted a restaurant. `guests`: how many it had. */
  restaurant_deleted: { restaurant: string; guests: number };
  /** Tables were added on the QR codes page (C4). `added`: how many. Never their names. */
  tables_added: { restaurant: string; added: number };
  /** The one code for the whole restaurant was made. */
  counter_code_added: { restaurant: string };
  /** The cards to print were opened. `codes`: how many different ones. */
  codes_printed: { restaurant: string; codes: number };
  /**
   * An owner agreed with dishes from a file, in the list of dishes to check. `dishes`: how many at
   * once; `price`: they set the price of the one.
   */
  menu_dishes_checked: { restaurant: string; dishes: number; price: boolean };
  /** A live menu was taken down. */
  menu_taken_down: { restaurant: string };
  /**
   * The sign-up for what an order gives opened (A2). `step`: where it starts, `phone`, `add_phone`
   * (back from Google) or `details`. `restaurant` is its slug.
   */
  welcome_claim_started: { restaurant: string; step: 'phone' | 'add_phone' | 'details' };
  /**
   * A sign-up code was texted (A2). `add_phone`: to add a number after Google. `linking`: after
   * Google, to sign in to the number's own account and connect Google to it.
   */
  welcome_code_sent: { restaurant: string; add_phone: boolean; linking: boolean };
  /**
   * The texted code was accepted, and there are details left to ask (A2). Without any, the order is
   * claimed in the same step (`order_perks_claimed`).
   */
  welcome_code_verified: { restaurant: string; add_phone: boolean };
  /**
   * A code sent while `linking` was accepted: the diner is in the number's account. `linked`:
   * Google now opens it too (false: Google stayed a separate account).
   */
  welcome_google_linked: { restaurant: string; linked: boolean };
  /** A sign-up step failed. `error` is the reason's code, never what the diner typed. */
  welcome_failed: {
    restaurant: string;
    step: 'send_code' | 'verify_code' | 'finish';
    error: string;
  };
  /** A reward page opened (A3). */
  reward_viewed: { restaurant: string; status: string };
  /**
   * "Get" on the "Get the app" banner, "Save to the app" on a reward (A10), or "Get the app" on
   * the page of a group's link.
   */
  app_banner_opened: { place: 'banner' | 'reward' | 'group' };
  /** The "Get the app" banner was dismissed for 7 days. */
  app_banner_dismissed: Record<string, never>;
}

export type AnalyticsEventName = keyof AnalyticsEvents;
