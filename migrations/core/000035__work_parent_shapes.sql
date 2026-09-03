-- Allow run, task, and run-plus-task work. Resume pins checkpoint and prior execution.

ALTER TABLE core.work_items DROP CONSTRAINT work_items_parent_check;
ALTER TABLE core.work_items ALTER COLUMN run_id DROP NOT NULL;
ALTER TABLE core.work_items ADD COLUMN case_id uuid;
ALTER TABLE core.work_items ADD COLUMN task_id uuid;
ALTER TABLE core.work_items ADD COLUMN pool_id uuid;
ALTER TABLE core.work_items ADD COLUMN resume_checkpoint_id uuid;
ALTER TABLE core.work_items ADD COLUMN prior_execution_id uuid;
ALTER TABLE core.work_items ADD CONSTRAINT work_items_parent_check CHECK (
  (parent_shape = 'run' AND run_id IS NOT NULL AND task_id IS NULL)
  OR (parent_shape = 'task' AND task_id IS NOT NULL AND case_id IS NOT NULL AND run_id IS NULL)
  OR (
    parent_shape = 'run_plus_task'
    AND run_id IS NOT NULL AND task_id IS NOT NULL AND case_id IS NOT NULL
  )
);
ALTER TABLE core.work_items
  ADD CONSTRAINT work_items_case_fk
    FOREIGN KEY (tenant_id, case_id) REFERENCES core.cases (tenant_id, case_id);
ALTER TABLE core.work_items
  ADD CONSTRAINT work_items_task_fk
    FOREIGN KEY (tenant_id, task_id) REFERENCES core.tasks (tenant_id, task_id);

ALTER TABLE core.executions ALTER COLUMN run_id DROP NOT NULL;
ALTER TABLE core.executions ADD COLUMN checkpoint_id uuid;
ALTER TABLE core.executions ADD COLUMN prior_execution_id uuid;
ALTER TABLE core.executions
  ADD CONSTRAINT executions_checkpoint_fk
    FOREIGN KEY (tenant_id, checkpoint_id) REFERENCES core.checkpoints (tenant_id, checkpoint_id);

ALTER TABLE core.checkpoints ADD COLUMN execution_id uuid;
ALTER TABLE core.checkpoints ADD COLUMN format_version integer NOT NULL DEFAULT 1;
ALTER TABLE core.checkpoints ADD CONSTRAINT checkpoints_format_check CHECK (format_version >= 1);
