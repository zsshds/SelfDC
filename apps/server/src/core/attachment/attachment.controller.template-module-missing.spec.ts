import { NotFoundException } from '@nestjs/common';
import { AttachmentController } from './attachment.controller';

describe('AttachmentController without the template module in the container', () => {
  it('answers 404 for template uploads', async () => {
    const moduleRef = { get: jest.fn(() => undefined) };
    const controller = new (AttachmentController as any)(
      ...Array(13).fill({}),
      moduleRef,
      {},
    );

    await expect(
      controller.findEditableTemplate(
        'template-id',
        { id: 'user-id' },
        { id: 'workspace-id' },
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(moduleRef.get).toHaveBeenCalled();
  });
});
