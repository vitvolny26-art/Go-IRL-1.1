import {it,expect} from 'vitest';
import source from './Master001CabinetHandoffPanel.tsx?raw';
import admin from './BeautyMasterOnboardingPanel.tsx?raw';
import claim from '../beauty/BeautyWorkspaceOwnerTransferClaimPage.tsx?raw';
it('directory exposes filters, targeted prep and existing final approval; acceptance is explicit',()=>{expect(admin).toContain('<Master001CabinetHandoffPanel />');expect(admin).toContain('<BeautyOwnerTransferPanel />');expect(source).toContain('window.confirm');expect(source).toContain('expectedRevision: cabinet.revision');expect(source).toContain('candidateId: candidate.user_id');expect(source).toContain('cabinet.block_reason');expect(source).toContain('master001_prepare_handoff');expect(source).toContain('Фильтр кабинетов');expect(claim).toContain('if (!accepted)');expect(claim).toContain('setAccepted(true)');});

it('allows explicit verification of an already-managed linked owner without promising advertising consent',()=>{
 expect(source).toContain("['platform_managed','master_managed'].includes(cabinet.management_state)");
 expect(source).toContain("['platform_managed','master_managed'].includes(c.management_state)");
 expect(source).toContain('master001_prepare_owner_confirmation');
 expect(source).toContain('Уже активные права не меняются.');
 expect(source).toContain('не даёт согласия на рекламу автоматически');
 expect(claim).toContain('Если вы уже владелец, права не изменятся.');
 expect(claim).toContain('Согласие на рекламу оформляется отдельно.');
});
