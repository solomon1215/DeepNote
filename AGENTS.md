# AGENTS.md - Project Instructions

## Project Overview
DeepNote - a full-stack note-taking application with AI features.
- Frontend: Vite + React + TypeScript + Ant Design + Tiptap
- Backend: Spring Boot + MyBatis + MySQL
- Database: MySQL (Docker container: full_notebook-mysql-1)

## Development Rules

### Git Workflow
**IMPORTANT**: After every code modification, you MUST commit the changes with a descriptive message.

```bash
git add .
git commit -m "type: description"
```

Commit message types:
- `feat`: New feature
- `fix`: Bug fix
- `refactor`: Code refactoring
- `style`: CSS/style changes
- `docs`: Documentation
- `chore`: Build/config changes

### Running Services
- Frontend dev server: `http://localhost:3000`
- Backend server: `http://localhost:8080`
- MySQL: Docker container `full_notebook-mysql-1`

### Commands
```bash
# Frontend
cd frontend && npm run dev

# Backend (Windows)
set JAVA_HOME=C:\Program Files\Java\jdk-26.0.2.1&& cd /d backend && mvn spring-boot:run

# TypeScript check
cd frontend && npx tsc --noEmit --skipLibCheck
```

### Code Conventions
- Use Chinese for UI text in new features (no i18n t() wrappers needed for new feature text)
- Follow existing code patterns and naming conventions
- Keep components modular and reusable

### Key Files
- `frontend/src/pages/` - Page components
- `frontend/src/components/` - Reusable components
- `frontend/src/store/api/` - RTK Query API definitions
- `backend/src/main/java/com/fullnotebook/` - Java source
- `backend/src/main/resources/schema.sql` - Database schema
