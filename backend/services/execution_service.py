import os
import tempfile

import papermill as pm

from utils.storage import resolve_storage_path


def execute_notebook(notebook_path: str) -> bytes:
    """Execute a notebook inside an ephemeral directory and return its bytes without leaving files on disk."""
    resolved_notebook_path = resolve_storage_path(notebook_path)
    with tempfile.TemporaryDirectory(prefix="omnix_exec_") as tmp_dir:
        output_path = os.path.join(tmp_dir, "executed_notebook.ipynb")
        pm.execute_notebook(resolved_notebook_path, output_path)
        with open(output_path, "rb") as file_obj:
            return file_obj.read()
