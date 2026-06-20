import pytest
import math
from unittest.mock import AsyncMock, MagicMock
from app.modules.admin.service import AdminService
from app.modules.admin.repository import AdminRepository

# створюємо об'єкти для тесту 
@pytest.fixture
def admin_repo():    
    repo = MagicMock(spec=AdminRepository)
    repo.list_reports_paginated = AsyncMock()
    return repo

@pytest.fixture
def admin_service(admin_repo):
    return AdminService(repo=admin_repo)

# Тести 
# Тестуємо логіку пагінації в методі list_reports сервісу AdminService
@pytest.mark.asyncio
async def test_list_reports_pagination_logic(admin_service, admin_repo):

    # Готуємо фейкові дані, які нібито повернула база
    mock_reports = [{"id": f"rep_{i}", "reason": "spam"} for i in range(1, 6)]
    limit = 2
    page = 1
    total_in_db = 5
    
    admin_repo.list_reports_paginated.return_value = (mock_reports[:limit], total_in_db)

    result = await admin_service.list_reports(status=None, page=page, limit=limit)

    # Перевіряємо результат
    assert result["total"] == 5
    assert len(result["items"]) == 2
    assert result["page"] == 1
    assert result["limit"] == 2
    assert result["pages"] == 3  
    
    # Перевіряємо, чи викликався репозиторій з правильними аргументами
    admin_repo.list_reports_paginated.assert_called_once_with(None, page, limit)

# Тестуємо випадок, коли база даних порожня і немає звітів
@pytest.mark.asyncio
async def test_pagination_empty_database(admin_service, admin_repo):
    
    # Репозиторій повертає порожній список і 0 загальної кількості
    admin_repo.list_reports_paginated.return_value = ([], 0)

    result = await admin_service.list_reports(status=None, page=1, limit=20)

    assert result["total"] == 0
    assert result["pages"] == 0
    assert result["items"] == []