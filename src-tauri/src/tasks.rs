//! Unified background task manager with per-task cancellation tokens.
//!
//! Replaces ad-hoc global `AtomicBool` flags and single-slot mutexes with a
//! structured task registry that supports clean cancellation and concurrency.

use creeper_core::download::CancelFlag;
use serde::Serialize;
use std::collections::HashMap;
use std::sync::Mutex;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum TaskKind {
    Install,
    Repair,
    Java,
    Content,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskSummary {
    pub task_id: String,
    pub kind: TaskKind,
    pub label: String,
}

struct ManagedTask {
    kind: TaskKind,
    label: String,
    cancel: CancelFlag,
}

#[derive(Default)]
pub struct TaskManager {
    tasks: Mutex<HashMap<String, ManagedTask>>,
}

impl TaskManager {
    pub fn new() -> Self {
        Self::default()
    }

    /// Start a new tracked task. When `exclusive_kind` is true, rejects if
    /// another task of the same kind is already running.
    pub fn register(
        &self,
        kind: TaskKind,
        label: impl Into<String>,
        exclusive_kind: bool,
    ) -> Result<(String, CancelFlag), String> {
        let mut guard = self.tasks.lock().unwrap_or_else(|e| e.into_inner());
        if exclusive_kind && guard.values().any(|task| task.kind == kind) {
            return Err("已有同类任务正在进行".to_string());
        }
        let task_id = uuid::Uuid::new_v4().to_string();
        let cancel = CancelFlag::new();
        guard.insert(
            task_id.clone(),
            ManagedTask {
                kind,
                label: label.into(),
                cancel: cancel.clone(),
            },
        );
        Ok((task_id, cancel))
    }

    pub fn finish(&self, task_id: &str) {
        let mut guard = self.tasks.lock().unwrap_or_else(|e| e.into_inner());
        guard.remove(task_id);
    }

    pub fn cancel_by_id(&self, task_id: &str) -> bool {
        let guard = self.tasks.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(task) = guard.get(task_id) {
            task.cancel.cancel();
            true
        } else {
            false
        }
    }

    pub fn cancel_kind(&self, kind: TaskKind) -> bool {
        let guard = self.tasks.lock().unwrap_or_else(|e| e.into_inner());
        let mut cancelled = false;
        for task in guard.values().filter(|t| t.kind == kind) {
            task.cancel.cancel();
            cancelled = true;
        }
        cancelled
    }

    pub fn has_kind(&self, kind: TaskKind) -> bool {
        let guard = self.tasks.lock().unwrap_or_else(|e| e.into_inner());
        guard.values().any(|task| task.kind == kind)
    }

    pub fn list(&self) -> Vec<TaskSummary> {
        let guard = self.tasks.lock().unwrap_or_else(|e| e.into_inner());
        guard
            .iter()
            .map(|(task_id, task)| TaskSummary {
                task_id: task_id.clone(),
                kind: task.kind,
                label: task.label.clone(),
            })
            .collect()
    }

    pub fn active_install_summary(&self) -> Option<TaskSummary> {
        let guard = self.tasks.lock().unwrap_or_else(|e| e.into_inner());
        guard
            .iter()
            .find(|(_, task)| matches!(task.kind, TaskKind::Install | TaskKind::Repair | TaskKind::Java))
            .map(|(task_id, task)| TaskSummary {
                task_id: task_id.clone(),
                kind: task.kind,
                label: task.label.clone(),
            })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn enforces_exclusive_kind_and_cancels_cleanly() {
        let mgr = TaskManager::new();
        let (id1, flag1) = mgr.register(TaskKind::Install, "Install 1.21.1", true).unwrap();
        assert!(mgr.register(TaskKind::Install, "Install 1.20.1", true).is_err());
        // Non-exclusive content task can run concurrently alongside install.
        let (id2, flag2) = mgr.register(TaskKind::Content, "Install Sodium", false).unwrap();
        assert_eq!(mgr.list().len(), 2);
        assert!(mgr.cancel_kind(TaskKind::Content));
        assert!(flag2.is_cancelled());
        assert!(!flag1.is_cancelled());
        mgr.finish(&id1);
        mgr.finish(&id2);
        assert!(mgr.list().is_empty());
    }
}
