import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Event } from '../../entities/event.entity';
import { EventLanguage } from '../../entities/event-language.entity';
import { CreateEventDto } from './dto/create-event.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import { ParticipationStatus } from '../../entities/participation.entity';
import { User, UserRole } from '../../entities/user.entity';

@Injectable()
export class EventsService {
  constructor(
    @InjectRepository(Event)
    private eventsRepository: Repository<Event>,

    @InjectRepository(EventLanguage)
    private eventLanguageRepository: Repository<EventLanguage>,
  ) {}

  async create(createEventDto: CreateEventDto, hostId: number) {
    const { languageIds, ...eventData } = createEventDto;

    const id = await this.eventsRepository.manager.transaction(
      async (manager) => {
        const event = manager.create(Event, { ...eventData, hostId });
        await manager.save(event);
        if (languageIds?.length) {
          await manager.insert(
            EventLanguage,
            languageIds.map((languageId) => ({
              eventId: event.id,
              languageId,
            })),
          );
        }
        await manager.update(
          User,
          { id: hostId, role: UserRole.USER },
          { role: UserRole.HOST },
        );
        return event.id;
      },
    );
    return this.findOne(id, hostId);
  }

  async findAll(city?: string) {
    const query = this.eventsRepository
      .createQueryBuilder('event')
      .leftJoinAndSelect('event.host', 'host')
      .leftJoinAndSelect('event.eventLanguages', 'eventLanguages')
      .leftJoinAndSelect('eventLanguages.language', 'language')
      .leftJoinAndSelect(
        'event.participations',
        'participations',
        'participations.status = :accepted',
        { accepted: ParticipationStatus.ACCEPTED },
      )
      .select([
        'event',
        'host.id',
        'host.firstName',
        'host.profilePicture',
        'eventLanguages',
        'language',
        'participations.id',
        'participations.status',
      ]);

    if (city) {
      query.where('LOWER(event.city) LIKE LOWER(:city)', { city: `%${city}%` });
    }

    return query.orderBy('event.eventDate', 'ASC').getMany();
  }

  async findOne(id: number, viewerId?: number) {
    const event = await this.eventsRepository.findOne({
      where: { id },
      relations: [
        'host',
        'eventLanguages',
        'eventLanguages.language',
        'participations',
        'participations.user',
      ],
      select: {
        host: { id: true, firstName: true, profilePicture: true },
        participations: {
          id: true,
          status: true,
          userId: true,
          user: { id: true, firstName: true, profilePicture: true },
        },
      },
    });

    if (!event) throw new NotFoundException(`Événement #${id} non trouvé`);
    // Only the requester sees their own pending or refused request.
    event.participations = event.participations.filter(
      (p) => p.status === ParticipationStatus.ACCEPTED || p.userId === viewerId,
    );
    return event;
  }

  async update(id: number, updateEventDto: UpdateEventDto, userId: number) {
    const event = await this.eventsRepository.findOne({ where: { id } });
    if (!event) throw new NotFoundException(`Événement #${id} non trouvé`);

    if (event.hostId !== userId) {
      throw new ForbiddenException("Seul l'hôte peut modifier cet événement");
    }

    const { languageIds, ...eventData } = updateEventDto;

    Object.assign(event, eventData);
    await this.eventsRepository.save(event);

    if (languageIds !== undefined) {
      // Supprime les anciennes langues et remet les nouvelles
      await this.eventLanguageRepository.delete({ eventId: id });
      if (languageIds.length > 0) {
        const eventLanguages = languageIds.map((languageId) =>
          this.eventLanguageRepository.create({ eventId: id, languageId }),
        );
        await this.eventLanguageRepository.save(eventLanguages);
      }
    }

    return this.findOne(id);
  }

  async remove(id: number, userId: number) {
    const event = await this.eventsRepository.findOne({ where: { id } });
    if (!event) throw new NotFoundException(`Événement #${id} non trouvé`);

    if (event.hostId !== userId) {
      throw new ForbiddenException("Seul l'hôte peut supprimer cet événement");
    }

    await this.eventsRepository.remove(event);
    return { message: `Événement #${id} supprimé avec succès` };
  }

  async getMyEvents(userId: number) {
    return this.eventsRepository.find({
      where: { hostId: userId },
      relations: [
        'eventLanguages',
        'eventLanguages.language',
        'participations',
      ],
    });
  }
}
