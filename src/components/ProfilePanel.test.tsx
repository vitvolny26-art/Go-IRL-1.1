import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProfilePanel } from "./ProfilePanel";

describe("ProfilePanel", () => {
  it("renders the compact owned shell without portal coupling", () => {
    const html = renderToStaticMarkup(
      <ProfilePanel
        language="en"
        editing={false}
        userRole="user"
        renderSection={(section) => <div>{section}</div>}
      />,
    );

    expect(html).toContain("data-profile-panel-section=\"identity\"");
    expect(html).toContain(">Preferences<");
    expect(html).toContain(">My GO IRL<");
    expect(html).toContain(">Privacy<");
    expect(html).toContain(">Account &amp; Security<");
    expect(html).toContain(">Diagnostics<");
    expect(html).not.toContain("profile-page");
    expect(html).not.toContain("/beauty/workspace");
  });

  it("offers sign-out for an owned web session, but not for a guest", () => {
    const props = { language: "ru" as const, editing: false, renderSection: () => null };
    expect(renderToStaticMarkup(<ProfilePanel {...props} />)).not.toContain("Выйти из аккаунта");
    const signOut = async () => {};
    expect(renderToStaticMarkup(<ProfilePanel {...props} onSignOut={signOut} />)).toContain(">Выйти из аккаунта<");
    expect(renderToStaticMarkup(<ProfilePanel {...props} editing onSignOut={signOut} />))
      .toMatch(/class="profile-sign-out"[^>]*disabled/);
  });

  it("does not render a standalone Beauty workspace banner", () => {
    for (const userRole of ["professional", "admin"] as const) {
      const html = renderToStaticMarkup(
        <ProfilePanel
          language="en"
          editing={false}
          userRole={userRole}
          renderSection={(section) => <div>{section}</div>}
        />,
      );

      expect(html).not.toContain("/beauty/workspace");
      expect(html).not.toContain("GO IRL Beauty");
    }
  });

  it("blocks other sections while identity editing is active", () => {
    const html = renderToStaticMarkup(
      <ProfilePanel
        language="en"
        editing
        userRole="user"
        renderSection={(section) => <div>{section}</div>}
      />,
    );

    expect(html).toContain("title=\"Finish editing your profile first\"");
    expect(html.match(/class="profile-panel-card[^"]*"[^>]*disabled=""/g)).toHaveLength(5);
  });
});
