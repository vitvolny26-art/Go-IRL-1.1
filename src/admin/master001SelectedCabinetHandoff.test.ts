import {it,expect} from 'vitest';
import source from './Master001CabinetHandoffPanel.tsx?raw';
import admin from './BeautyMasterOnboardingPanel.tsx?raw';
import claim from '../beauty/BeautyWorkspaceOwnerTransferClaimPage.tsx?raw';
it('directory exposes filters, targeted prep and existing final approval; acceptance is explicit',()=>{expect(admin).toContain('<Master001CabinetHandoffPanel />');expect(admin).toContain('<BeautyOwnerTransferPanel />');expect(source).toContain('window.confirm');expect(source).toContain('expectedRevision: cabinet.revision');expect(source).toContain('candidateId: candidate.user_id');expect(source).toContain('cabinet.block_reason');expect(source).toContain('master001_prepare_handoff');expect(source).toContain('Фильтр кабинетов');expect(claim).toContain('if (!accepted)');expect(claim).toContain('setAccepted(true)');});
