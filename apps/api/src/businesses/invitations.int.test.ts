import { createdInvitationSchema, invitationPreviewSchema } from '@jays/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { approvedShop } from '../testing/commerce.js';
import { bearer, type Harness, signUp, startHarness, uniqueEmail } from '../testing/harness.js';

// Invitation links for people without an account yet (audit P1-5, ADR-0046).
let h: Harness;
beforeAll(async () => {
  h = await startHarness();
});
afterAll(async () => {
  await h.close();
});

const tokenOf = (link: string) => link.slice(link.indexOf('#') + 1);

describe('business invitation links', () => {
  it('only the invited contact can accept, once', async () => {
    const shop = await approvedShop(h);
    const owner = bearer(shop.owner);
    const email = uniqueEmail('invitee');
    const created = createdInvitationSchema.parse(
      (
        await h
          .http()
          .post(`/v1/businesses/${shop.businessId}/invitations`)
          .set('Authorization', owner)
          .send({ identifier: email, permissions: ['fulfillment'] })
          .expect(201)
      ).body,
    );
    expect(created.link).toMatch(/\/join#[A-Za-z0-9_-]{40,}$/);
    expect(created.status).toBe('pending');
    const token = tokenOf(created.link);
    const stored = await h.db
      .selectFrom('business_invitations')
      .select('token_hash')
      .where('id', '=', created.id)
      .executeTakeFirstOrThrow();
    expect(stored.token_hash).not.toContain(token);

    // Someone else who got the link cannot use it.
    const stranger = await signUp(h, uniqueEmail('stranger'));
    const strangerPreview = invitationPreviewSchema.parse(
      (
        await h
          .http()
          .post('/v1/invitations/preview')
          .set('Authorization', bearer(stranger))
          .send({ token })
          .expect(200)
      ).body,
    );
    expect(strangerPreview.contactMatches).toBe(false);
    const refused = await h
      .http()
      .post('/v1/invitations/accept')
      .set('Authorization', bearer(stranger))
      .send({ token })
      .expect(403);
    expect(refused.body.error.code).toBe('INVITATION_OTHER_CONTACT');

    // The invited person signs up with that email and joins.
    const invitee = await signUp(h, email);
    const accepted = await h
      .http()
      .post('/v1/invitations/accept')
      .set('Authorization', bearer(invitee))
      .send({ token })
      .expect(200);
    expect(accepted.body.businessId).toBe(shop.businessId);
    const members = await h
      .http()
      .get(`/v1/businesses/${shop.businessId}/members`)
      .set('Authorization', owner)
      .expect(200);
    expect(
      members.body.items.find((m: { userId: string }) => m.userId === invitee.user.id),
    ).toMatchObject({ status: 'active', permissions: ['fulfillment'] });
    const again = await h
      .http()
      .post('/v1/invitations/accept')
      .set('Authorization', bearer(invitee))
      .send({ token })
      .expect(404);
    expect(again.body.error.code).toBe('INVITATION_INVALID');
  });

  it('can be cancelled, and a manager cannot grant finance', async () => {
    const shop = await approvedShop(h);
    const owner = bearer(shop.owner);
    const email = uniqueEmail('cancelled');
    const created = createdInvitationSchema.parse(
      (
        await h
          .http()
          .post(`/v1/businesses/${shop.businessId}/invitations`)
          .set('Authorization', owner)
          .send({ identifier: email, permissions: ['manager'] })
          .expect(201)
      ).body,
    );
    await h
      .http()
      .delete(`/v1/businesses/${shop.businessId}/invitations/${created.id}`)
      .set('Authorization', owner)
      .expect(204);
    const invitee = await signUp(h, email);
    await h
      .http()
      .post('/v1/invitations/accept')
      .set('Authorization', bearer(invitee))
      .send({ token: tokenOf(created.link) })
      .expect(404);
    const list = await h
      .http()
      .get(`/v1/businesses/${shop.businessId}/invitations`)
      .set('Authorization', owner)
      .expect(200);
    expect(list.body.items[0]).toMatchObject({ id: created.id, status: 'revoked' });

    // A manager (who joined by link) cannot hand out finance access.
    const managerEmail = uniqueEmail('manager');
    const managerInvite = createdInvitationSchema.parse(
      (
        await h
          .http()
          .post(`/v1/businesses/${shop.businessId}/invitations`)
          .set('Authorization', owner)
          .send({ identifier: managerEmail, permissions: ['manager'] })
          .expect(201)
      ).body,
    );
    const manager = await signUp(h, managerEmail);
    await h
      .http()
      .post('/v1/invitations/accept')
      .set('Authorization', bearer(manager))
      .send({ token: tokenOf(managerInvite.link) })
      .expect(200);
    await h
      .http()
      .post(`/v1/businesses/${shop.businessId}/invitations`)
      .set('Authorization', bearer(manager))
      .send({ identifier: uniqueEmail('x'), permissions: ['finance'] })
      .expect(403);
  });
});
