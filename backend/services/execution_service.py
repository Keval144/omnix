import os
import tempfile

import papermill as pm

from utils.storage import download_s3_to_tempfile, is_s3_path, resolve_storage_path


def execute_notebook(notebook_path: str) -> bytes:
    """Execute a notebook inside an ephemeral directory and return its bytes without leaving files on disk."""
    if is_s3_path(notebook_path):
        with download_s3_to_tempfile(notebook_path, suffix=".ipynb") as local_nb_path:
            return _execute_local_notebook(local_nb_path)
    resolved_notebook_path = resolve_storage_path(notebook_path)
    return _execute_local_notebook(resolved_notebook_path)


def _execute_local_notebook(local_notebook_path: str) -> bytes:
    with tempfile.TemporaryDirectory(prefix="omnix_exec_") as tmp_dir:
        output_path = os.path.join(tmp_dir, "executed_notebook.ipynb")
        pm.execute_notebook(local_notebook_path, output_path)
        with open(output_path, "rb") as file_obj:
            return file_obj.read()
