import { describe, expect, it } from 'vitest';
import { z } from 'zod';

describe('ProjectApi - task-search endpoint', () => {
  describe('TaskSearchSchema validation', () => {
    const TaskSearchSchema = z.object({
      projectDir: z.string().min(1, 'Project directory is required'),
      taskId: z.string().min(1, 'Task id is required'),
      query: z.string().min(1, 'Query is required'),
      maxTokens: z.number().int().min(1).optional().default(10000),
    });

    it('should validate request with query and maxTokens', () => {
      const result = TaskSearchSchema.safeParse({
        projectDir: '/test/project',
        taskId: 'task-123',
        query: 'refactor +utils',
        maxTokens: 5000,
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.maxTokens).toBe(5000);
      }
    });

    it('should default maxTokens when omitted', () => {
      const result = TaskSearchSchema.safeParse({
        projectDir: '/test/project',
        taskId: 'task-123',
        query: 'search query',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.maxTokens).toBe(10000);
      }
    });

    it('should reject request with missing query', () => {
      const result = TaskSearchSchema.safeParse({ projectDir: '/test/project', taskId: 'task-123' });
      expect(result.success).toBe(false);
    });

    it('should reject request with non-positive maxTokens', () => {
      const result = TaskSearchSchema.safeParse({
        projectDir: '/test/project',
        taskId: 'task-123',
        query: 'search query',
        maxTokens: 0,
      });
      expect(result.success).toBe(false);
    });
  });
});

describe('ProjectApi - create-task endpoint (extended)', () => {
  describe('CreateNewTaskSchema validation', () => {
    const CreateNewTaskSchema = z.object({
      projectDir: z.string().min(1, 'Project directory is required'),
      parentId: z.string().nullable().optional(),
      name: z.string().optional(),
      activate: z.boolean().optional(),
      agentProfileId: z.string().optional(),
      model: z.string().optional(),
      autonomyMode: z.enum(['manual', 'guided', 'autonomous']).optional(),
      workingMode: z.enum(['local', 'worktree']).optional(),
      mode: z.string().optional(),
    });

    it('should validate minimal request (backward compatible)', () => {
      const result = CreateNewTaskSchema.safeParse({ projectDir: '/test/project', name: 'My Task', activate: true });
      expect(result.success).toBe(true);
    });

    it('should validate request with delegation parameters', () => {
      const result = CreateNewTaskSchema.safeParse({
        projectDir: '/test/project',
        name: 'My Task',
        agentProfileId: 'coder',
        model: 'anthropic/claude-sonnet-4',
        autonomyMode: 'autonomous',
        workingMode: 'worktree',
        mode: 'agent',
      });
      expect(result.success).toBe(true);
    });

    it('should reject invalid autonomyMode', () => {
      const result = CreateNewTaskSchema.safeParse({
        projectDir: '/test/project',
        autonomyMode: 'invalid',
      });
      expect(result.success).toBe(false);
    });

    it('should reject invalid workingMode', () => {
      const result = CreateNewTaskSchema.safeParse({
        projectDir: '/test/project',
        workingMode: 'remote',
      });
      expect(result.success).toBe(false);
    });
  });
});
